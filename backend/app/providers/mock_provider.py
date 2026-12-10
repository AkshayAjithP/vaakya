import difflib
import re
from app.prompts import PromptMessages
from app.providers.base import (
    BaseCorrectionProvider,
    ProviderBatchResult,
    ProviderExplanationResult,
    ProviderTransformResult,
)
from app.schemas.correction import TONE_METADATA, ToneOption, ToneRewriteResult
from app.schemas.explanations import ExplanationItem
from app.schemas.transformations import TransformationItem, TransformationOperation


class MockCorrectionProvider(BaseCorrectionProvider):
    """Deterministic mock provider demonstrating realistic differences across all 8 tones."""

    model_name = "mock"
    is_mock = True

    _LEAVE_EXAMPLE_KEY = "i am not feeling good, can i take a leave tomorrow and friday?"

    _LEAVE_EXAMPLE_OUTPUTS: dict[str, str] = {
        "grammar_only": "I'm not feeling well. Can I take leave tomorrow and Friday?",
        ToneOption.NATURAL.value: "I'm not feeling well. Can I take tomorrow and Friday off?",
        ToneOption.SIMPLE.value: "I feel sick. Can I take off tomorrow and Friday?",
        ToneOption.POLITE.value: "I'm not feeling well. Would it be possible for me to take leave tomorrow and Friday?",
        ToneOption.PROFESSIONAL.value: "I'm feeling unwell and would like to request leave for tomorrow and Friday.",
        ToneOption.FORMAL.value: "I am currently unwell and kindly request a leave of absence for tomorrow and Friday.",
        ToneOption.CASUAL.value: "Hey, I'm not feeling great—mind if I take tomorrow and Friday off?",
        ToneOption.CONCISE.value: "I'm unwell; requesting leave tomorrow and Friday.",
        ToneOption.FRIENDLY.value: "Hi there! I'm feeling a bit under the weather—could I please take tomorrow and Friday off?",
    }

    _GRAMMAR_FIXES: tuple[tuple[str, str], ...] = (
        (r"\bi\b", "I"),
        (r"\bim\b", "I'm"),
        (r"\bi'm\b", "I'm"),
        (r"\bdont\b", "don't"),
        (r"\bdoesnt\b", "doesn't"),
        (r"\bdidnt\b", "didn't"),
        (r"\bcant\b", "can't"),
        (r"\bwont\b", "won't"),
        (r"\bthats\b", "that's"),
        (r"\bteh\b", "the"),
        (r"\brecieve\b", "receive"),
        (r"\bseperate\b", "separate"),
        (r"\bdefinately\b", "definitely"),
        (r"\boccured\b", "occurred"),
        (r"\buntill\b", "until"),
        (r"\bshe go\b", "she goes"),
        (r"\bhe go\b", "he goes"),
        (r"\bthey was\b", "they were"),
        (r"\bwe was\b", "we were"),
        (r"\bi doesnt\b", "I don't"),
        (r"\btake a leave\b", "take leave"),
    )

    _CASUAL_TO_STANDARD: tuple[tuple[str, str], ...] = (
        (r"\bgonna\b", "going to"),
        (r"\bwanna\b", "want to"),
        (r"\bkinda\b", "kind of"),
        (r"\bgotta\b", "have to"),
        (r"\bbtw\b", "by the way"),
    )

    async def generate_batch(
        self,
        original_text: str,
        selected_tones: list[ToneOption],
        prompt: PromptMessages,
    ) -> ProviderBatchResult:
        _ = prompt
        grammar_only = await self.generate_grammar_only(original_text)
        tone_results = [
            await self.generate_tone_rewrite(original_text, grammar_only, tone)
            for tone in selected_tones
        ]
        return ProviderBatchResult(
            grammar_only=grammar_only,
            tone_results=tone_results,
            model_used=self.model_name,
            is_mock=self.is_mock,
            usage=None,
        )

    async def generate_grammar_only(self, original_text: str) -> str:
        if original_text.strip().lower() == self._LEAVE_EXAMPLE_KEY:
            return self._LEAVE_EXAMPLE_OUTPUTS["grammar_only"]

        paragraphs = original_text.split("\n\n")
        corrected_paragraphs = [self._clean_paragraph_grammar(p) for p in paragraphs]
        return "\n\n".join(corrected_paragraphs)

    async def generate_tone_rewrite(
        self,
        original_text: str,
        grammar_only: str,
        tone: ToneOption,
    ) -> ToneRewriteResult:
        if original_text.strip().lower() == self._LEAVE_EXAMPLE_KEY:
            rewritten = self._LEAVE_EXAMPLE_OUTPUTS[tone.value]
        else:
            paragraphs = grammar_only.split("\n\n")
            rewritten = "\n\n".join(
                self._transform_paragraph_for_tone(p, tone) for p in paragraphs
            )

        meta = TONE_METADATA[tone]
        return ToneRewriteResult(
            tone=tone,
            label=meta["label"],
            description=meta["description"],
            corrected_text=rewritten,
        )

    def _clean_paragraph_grammar(self, paragraph: str) -> str:
        cleaned = paragraph.strip()
        for pattern, replacement in self._GRAMMAR_FIXES:
            cleaned = re.sub(pattern, replacement, cleaned, flags=re.IGNORECASE)

        cleaned = re.sub(r"\s+([,.!?;:])", r"\1", cleaned)
        cleaned = re.sub(r"([,.!?;:])([^\s\n])", r"\1 \2", cleaned)
        cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()

        if cleaned and cleaned[0].islower():
            cleaned = cleaned[0].upper() + cleaned[1:]

        if cleaned and cleaned[-1] not in ".!?":
            is_question = bool(
                re.match(
                    r"^(can|could|would|will|should|do|does|did|is|are|was|were|what|when|where|why|how)\b",
                    cleaned,
                    flags=re.IGNORECASE,
                )
            )
            cleaned += "?" if is_question else "."

        return cleaned

    def _transform_paragraph_for_tone(self, paragraph: str, tone: ToneOption) -> str:
        text = paragraph.strip()
        for pattern, replacement in self._CASUAL_TO_STANDARD:
            if tone in (ToneOption.PROFESSIONAL, ToneOption.FORMAL, ToneOption.POLITE):
                text = re.sub(pattern, replacement, text, flags=re.IGNORECASE)

        end_punct = text[-1] if text and text[-1] in ".!?" else "."
        is_question = end_punct == "?"
        body = text[:-1].strip() if text and text[-1] in ".!?" else text
        lowered = body[0].lower() + body[1:] if len(body) > 1 else body.lower()

        if tone == ToneOption.NATURAL:
            return f"Just checking — {lowered}?" if is_question else f"To put it naturally, {lowered}."
        if tone == ToneOption.SIMPLE:
            simplified = re.sub(r"\butilize\b", "use", body, flags=re.IGNORECASE)
            simplified = re.sub(r"\bcommence\b", "start", simplified, flags=re.IGNORECASE)
            simplified = re.sub(r"\bassistance\b", "help", simplified, flags=re.IGNORECASE)
            start = simplified[0].lower() + simplified[1:] if len(simplified) > 1 else simplified.lower()
            return f"In simple terms, {start}{end_punct}"
        if tone == ToneOption.POLITE:
            return f"If you don't mind me asking, {lowered}?" if is_question else f"Please note that {lowered}."
        if tone == ToneOption.PROFESSIONAL:
            return f"Could you please clarify: {lowered}?" if is_question else f"For your awareness, {lowered}."
        if tone == ToneOption.FORMAL:
            return f"May I kindly inquire whether {lowered}?" if is_question else f"I would like to formally state that {lowered}."
        if tone == ToneOption.CASUAL:
            return f"Hey, quick question — {lowered}?" if is_question else f"Hey, just so you know, {lowered}!"
        if tone == ToneOption.CONCISE:
            words = body.split()
            if len(words) > 10:
                return f"{' '.join(words[:10]).rstrip(',;:')}{end_punct}"
            return f"{body}{end_punct}"
        if tone == ToneOption.FRIENDLY:
            return f"Hi! Hope you're doing well — {lowered}?" if is_question else f"Hi! Just wanted to share that {lowered}."
        return text

    async def generate_transformation(
        self,
        original_text: str,
        operation: TransformationOperation,
        prompt: PromptMessages,
    ) -> ProviderTransformResult:
        _ = prompt
        cleaned = self._clean_paragraph_grammar(original_text.replace("\n\n", " "))
        body = cleaned[:-1].strip() if cleaned and cleaned[-1] in ".!?" else cleaned
        end_punct = cleaned[-1] if cleaned and cleaned[-1] in ".!?" else "."
        lowered = body[0].lower() + body[1:] if len(body) > 1 else body.lower()

        if operation == TransformationOperation.REPHRASE:
            items = [
                TransformationItem(id="1", text=cleaned),
                TransformationItem(id="2", text=f"In other words, {lowered}{end_punct}"),
                TransformationItem(id="3", text=f"Put another way, {lowered}{end_punct}"),
            ]
        elif operation == TransformationOperation.SHORTEN:
            words = body.split()
            short_1 = " ".join(words[: max(3, len(words) // 2)]).rstrip(",;:") + end_punct
            short_2 = " ".join(words[: max(4, (len(words) * 2) // 3)]).rstrip(",;:") + end_punct
            if short_2 == short_1:
                short_2 = f"Briefly: {short_1}"
            short_3 = f"Summary: {short_1}"
            items = [
                TransformationItem(id="1", text=short_1),
                TransformationItem(id="2", text=short_2),
                TransformationItem(id="3", text=short_3),
            ]
        elif operation == TransformationOperation.EXPAND:
            items = [
                TransformationItem(
                    id="1",
                    text=f"To state this more completely, {lowered}{end_punct}",
                ),
                TransformationItem(
                    id="2",
                    text=f"For additional clarity, the main point is that {lowered}{end_punct}",
                ),
            ]
        elif operation == TransformationOperation.IMPROVE_CLARITY:
            items = [
                TransformationItem(id="1", text=cleaned),
                TransformationItem(
                    id="2",
                    text=f"To make this clearer: {lowered}{end_punct}",
                ),
                TransformationItem(
                    id="3",
                    text=f"In clear terms, {lowered}{end_punct}",
                ),
            ]
        elif operation == TransformationOperation.CUSTOM:
            items = [
                TransformationItem(id="1", text=cleaned),
                TransformationItem(
                    id="2",
                    text=f"Tailored version: {cleaned}",
                ),
                TransformationItem(
                    id="3",
                    text=f"Refined per instructions — {lowered}{end_punct}",
                ),
            ]
        else:
            raise ValueError(f"Unsupported operation: {operation}")

        return ProviderTransformResult(
            results=items,
            model_used=self.model_name,
            is_mock=self.is_mock,
            usage=None,
        )

    async def generate_explanations(
        self,
        original_text: str,
        corrected_text: str,
        prompt: PromptMessages,
    ) -> ProviderExplanationResult:
        _ = prompt
        orig_clean = original_text.strip()
        corr_clean = corrected_text.strip()

        if orig_clean == corr_clean:
            explanations: list[ExplanationItem] = []
        elif (
            orig_clean.lower() == self._LEAVE_EXAMPLE_KEY
            and corr_clean == self._LEAVE_EXAMPLE_OUTPUTS["grammar_only"]
        ):
            explanations = [
                ExplanationItem(
                    original="I am not feeling good",
                    corrected="I'm not feeling well",
                    category="Word Choice",
                    explanation="'Feeling well' is the standard expression for describing physical health.",
                    rule="Use 'well' rather than 'good' when referring to health.",
                ),
                ExplanationItem(
                    original="good, can",
                    corrected="well. Can",
                    category="Punctuation",
                    explanation="Separated two independent clauses instead of joining them with a comma splice.",
                    rule="Avoid comma splices between independent clauses.",
                ),
                ExplanationItem(
                    original="take a leave",
                    corrected="take leave",
                    category="Article Usage",
                    explanation="In this context, 'leave' is uncountable and does not require the article 'a'.",
                    rule="Omit indefinite articles before uncountable nouns like 'leave'.",
                ),
            ]
        else:
            explanations = self._diff_explanations(orig_clean, corr_clean)

        return ProviderExplanationResult(
            explanations=explanations,
            model_used=self.model_name,
            is_mock=self.is_mock,
            usage=None,
        )

    @staticmethod
    def _diff_explanations(original_text: str, corrected_text: str) -> list[ExplanationItem]:
        orig_tokens = original_text.split()
        corr_tokens = corrected_text.split()
        matcher = difflib.SequenceMatcher(a=orig_tokens, b=corr_tokens)
        items: list[ExplanationItem] = []

        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == "equal":
                continue
            orig_seg = " ".join(orig_tokens[i1:i2]).strip()
            corr_seg = " ".join(corr_tokens[j1:j2]).strip()
            if not orig_seg or not corr_seg or orig_seg == corr_seg:
                continue

            if orig_seg.lower() == corr_seg.lower():
                category = "Capitalization"
                explanation = f"Capitalized '{corr_seg}' to follow standard English capitalization."
                rule = "Capitalize sentence beginnings and proper nouns."
            elif orig_seg.rstrip(".,!?;:") == corr_seg.rstrip(".,!?;:"):
                category = "Punctuation"
                explanation = f"Updated punctuation from '{orig_seg}' to '{corr_seg}'."
                rule = "End sentences and clauses with appropriate punctuation."
            else:
                category = "Grammar"
                explanation = f"Replaced '{orig_seg}' with '{corr_seg}' for grammatical accuracy."
                rule = "Use standard spelling and grammatical agreement."

            items.append(
                ExplanationItem(
                    original=orig_seg,
                    corrected=corr_seg,
                    category=category,
                    explanation=explanation,
                    rule=rule,
                )
            )
        return items
