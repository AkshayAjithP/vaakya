import difflib
import re
from app.prompts import PromptMessages
from app.providers.base import (
    BaseCorrectionProvider,
    ProviderBatchResult,
    ProviderEmailResult,
    ProviderExplanationResult,
    ProviderSmartReplyResult,
    ProviderTransformResult,
    ProviderTranslationResult,
)
from app.schemas.correction import TONE_METADATA, ToneOption, ToneRewriteResult
from app.schemas.email import EmailTone
from app.schemas.explanations import ExplanationItem
from app.schemas.smart_reply import ReplyTone
from app.schemas.tone_analysis import (
    AssertivenessAssessment,
    AssertivenessLevel,
    ClarityAssessment,
    ClarityLevel,
    CommunicationQuality,
    ConcisenessAssessment,
    ConcisenessLevel,
    ConfidenceLevel,
    ContextSufficiency,
    EmotionalSignalItem,
    EmotionLabel,
    EvidencePhrase,
    IntensityLevel,
    PolitenessAssessment,
    PolitenessLevel,
    ProfessionalismAssessment,
    ProfessionalismLevel,
    RecipientPerception,
    ToneAnalysisResponse,
    ToneAssessment,
    ToneLabel,
)
from app.schemas.transformations import TransformationItem, TransformationOperation
from app.schemas.translation import TargetLanguage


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

    async def generate_email(
        self,
        topic: str,
        key_points: str,
        tone: EmailTone,
        prompt: PromptMessages,
    ) -> ProviderEmailResult:
        _ = prompt
        clean_topic = topic.strip().rstrip(".")
        lines = [
            ln.lstrip("-•* ").strip()
            for ln in key_points.splitlines()
            if ln.strip()
        ]
        summary = " ".join(
            self._clean_paragraph_grammar(ln) for ln in lines
        )

        greeting = {
            EmailTone.PROFESSIONAL: "Hi [Recipient Name],",
            EmailTone.FORMAL: "Dear [Recipient Name],",
            EmailTone.FRIENDLY: "Hi [Recipient Name]!",
            EmailTone.POLITE: "Hello [Recipient Name],",
            EmailTone.CONCISE: "Hi [Recipient Name],",
        }[tone]

        closing = {
            EmailTone.PROFESSIONAL: "Best regards,\n[Your Name]",
            EmailTone.FORMAL: "Sincerely,\n[Your Name]",
            EmailTone.FRIENDLY: "Warm regards,\n[Your Name]",
            EmailTone.POLITE: "Kind regards,\n[Your Name]",
            EmailTone.CONCISE: "Thanks,\n[Your Name]",
        }[tone]

        subject = clean_topic[0].upper() + clean_topic[1:] if clean_topic else "Follow-up"
        if tone == EmailTone.FORMAL:
            body = f"{greeting}\n\nI am writing regarding {clean_topic.lower()}. {summary}\n\nThank you for your time and consideration.\n\n{closing}"
        elif tone == EmailTone.FRIENDLY:
            body = f"{greeting}\n\nHope you're doing well! I wanted to reach out about {clean_topic.lower()}. {summary}\n\n{closing}"
        elif tone == EmailTone.POLITE:
            body = f"{greeting}\n\nI hope this message finds you well. Regarding {clean_topic.lower()}, {summary[0].lower() + summary[1:] if len(summary) > 1 else summary}\n\nThank you very much for your understanding.\n\n{closing}"
        elif tone == EmailTone.CONCISE:
            body = f"{greeting}\n\n{summary}\n\n{closing}"
        else:
            body = f"{greeting}\n\nI am writing to follow up on {clean_topic.lower()}. {summary}\n\nPlease let me know if you need any further details.\n\n{closing}"

        return ProviderEmailResult(
            subject=subject,
            body=body,
            model_used=self.model_name,
            is_mock=self.is_mock,
            usage=None,
        )

    _MANGLISH_EXAMPLES: dict[str, str] = {
        "ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല.": "Njan innu office-il varilla. Enikku sukhamilla.",
        "നിങ്ങൾ എപ്പോൾ വരും?": "Ningal eppol varum?",
        "എനിക്ക് ഈ ജോലി പൂർത്തിയാക്കണം.": "Enikku ee joli poorthiyakkanam.",
    }

    _MALAYALAM_TRANSLITERATION_MAP: dict[str, str] = {
        "അ": "a", "ആ": "aa", "ഇ": "i", "ഈ": "ee", "ഉ": "u", "ഊ": "oo",
        "എ": "e", "ഏ": "e", "ഐ": "ai", "ഒ": "o", "ഓ": "o", "ഔ": "au",
        "ക": "ka", "ഖ": "kha", "ഗ": "ga", "ഘ": "gha", "ങ": "nga",
        "ച": "cha", "ഛ": "chha", "ജ": "ja", "ഝ": "jha", "ഞ": "nja",
        "ട": "ta", "ഠ": "tha", "ഡ": "da", "ഢ": "dha", "ണ": "na",
        "ത": "tha", "ഥ": "tha", "ദ": "da", "ധ": "dha", "ന": "na",
        "പ": "pa", "ഫ": "pha", "ബ": "ba", "ഭ": "bha", "മ": "ma",
        "യ": "ya", "ര": "ra", "ല": "la", "വ": "va", "ശ": "sha",
        "ഷ": "sha", "സ": "sa", "ഹ": "ha", "ള": "la", "ഴ": "zha", "റ": "ra",
        "ാ": "aa", "ി": "i", "ീ": "ee", "ു": "u", "ൂ": "oo",
        "െ": "e", "േ": "e", "ൈ": "ai", "ൊ": "o", "ോ": "o", "ൗ": "au",
        "ം": "m", "ഃ": "h", "്": "", "ൻ": "n", "ൽ": "l", "ൾ": "l", "ർ": "r", "ൺ": "n",
    }

    async def generate_translation(
        self,
        text: str,
        target_language: TargetLanguage,
        prompt: PromptMessages,
    ) -> ProviderTranslationResult:
        _ = prompt
        clean = text.strip()
        detected = self._detect_source_language(clean)

        if target_language == TargetLanguage.MANGLISH:
            if clean in self._MANGLISH_EXAMPLES:
                translated = self._MANGLISH_EXAMPLES[clean]
            elif detected == "Malayalam":
                translated = self._transliterate_malayalam_to_manglish(clean)
            else:
                translated = "Njan ithu Manglish-il parayunnu: " + clean
        elif target_language == TargetLanguage.ENGLISH:
            if clean == "ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല.":
                translated = "I will not come to the office today. I am not feeling well."
            elif clean == "നിങ്ങൾ എപ്പോൾ വരും?":
                translated = "When will you come?"
            else:
                translated = self._clean_paragraph_grammar(clean) if detected == "English" else f"[English] {clean}"
        elif target_language == TargetLanguage.MALAYALAM:
            translated = (
                "ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല."
                if "not feeling" in clean.lower() or "office" in clean.lower()
                else f"മലയാളം വിവർത്തനം: {clean}"
            )
        elif target_language == TargetLanguage.HINDI:
            translated = f"हिन्दी अनुवाद: {clean}"
        elif target_language == TargetLanguage.MARATHI:
            translated = f"मराठी भाषांतर: {clean}"
        else:
            translated = clean

        return ProviderTranslationResult(
            detected_source_language=detected,
            translated_text=translated,
            model_used=self.model_name,
            is_mock=self.is_mock,
            usage=None,
        )

    @staticmethod
    def _detect_source_language(text: str) -> str:
        if any("\u0d00" <= ch <= "\u0d7f" for ch in text):
            return "Malayalam"
        if any("\u0900" <= ch <= "\u097f" for ch in text):
            return "Hindi / Marathi"
        return "English"

    def _transliterate_malayalam_to_manglish(self, text: str) -> str:
        out: list[str] = []
        for ch in text:
            if ch in self._MALAYALAM_TRANSLITERATION_MAP:
                out.append(self._MALAYALAM_TRANSLITERATION_MAP[ch])
            elif "\u0d00" <= ch <= "\u0d7f":
                continue
            else:
                out.append(ch)
        result = "".join(out).strip()
        return result or "Manglish output"

    async def generate_smart_reply(
        self,
        incoming_message: str,
        intended_reply: str | None,
        key_points: list[str],
        tone: ReplyTone,
        prompt: PromptMessages,
    ) -> ProviderSmartReplyResult:
        _ = prompt
        segments: list[str] = []
        if intended_reply and intended_reply.strip():
            segments.append(self._ensure_sentence(intended_reply.strip()))
        for point in key_points:
            cleaned = point.strip()
            if cleaned and cleaned.lower() not in {s.lower().rstrip(".!?") for s in segments}:
                segments.append(self._ensure_sentence(cleaned))

        body_text = " ".join(segments) if segments else "Thank you for your message."
        combined_lower = f"{intended_reply or ''} {' '.join(key_points)}".lower()

        needs_clarification = False
        clarification_note: str | None = None
        if (
            ("confirmed" in combined_lower and "cancelled" in combined_lower)
            or ("approve" in combined_lower and "reject" in combined_lower)
            or ("???" in combined_lower)
        ):
            needs_clarification = True
            clarification_note = (
                "Some of your key points or notes appear to conflict. "
                "Please review and clarify before sending."
            )

        is_email_like = len(incoming_message) > 160 or "dear " in incoming_message.lower()
        tone_prefixes: dict[ReplyTone, str] = {
            ReplyTone.PROFESSIONAL: "Hi,\n\n" if is_email_like else "Hi, ",
            ReplyTone.FORMAL: "Dear Sender,\n\n",
            ReplyTone.FRIENDLY: "Hey! ",
            ReplyTone.POLITE: "Hi, thank you for reaching out. ",
            ReplyTone.CASUAL: "Hey, ",
            ReplyTone.CONFIDENT: "Hi — ",
            ReplyTone.DIPLOMATIC: "Thank you for sharing this. ",
            ReplyTone.CONCISE: "",
        }
        tone_closings: dict[ReplyTone, str] = {
            ReplyTone.PROFESSIONAL: "\n\nBest regards," if is_email_like else "",
            ReplyTone.FORMAL: "\n\nSincerely,",
            ReplyTone.FRIENDLY: " Let me know if you need anything else!",
            ReplyTone.POLITE: " Please let me know if this works for you.",
            ReplyTone.CASUAL: " Let me know what you think!",
            ReplyTone.CONFIDENT: "",
            ReplyTone.DIPLOMATIC: " Happy to discuss further if needed.",
            ReplyTone.CONCISE: "",
        }

        reply = f"{tone_prefixes[tone]}{body_text}{tone_closings[tone]}".strip()

        return ProviderSmartReplyResult(
            reply=reply,
            needs_clarification=needs_clarification,
            clarification_note=clarification_note,
            model_used=self.model_name,
            is_mock=self.is_mock,
            usage=None,
        )

    async def analyze_tone(
        self,
        text: str,
        context: str | None,
        prompt: PromptMessages,
    ) -> ToneAnalysisResponse:
        _ = (context, prompt)
        lowered = text.lower()
        words = text.split()

        if len(words) <= 3 or len(text.strip()) <= 20:
            return ToneAnalysisResponse(
                original_text=text,
                summary=(
                    "The message is very brief, so its tone appears neutral or clipped, "
                    "and additional context is needed to interpret intent reliably."
                ),
                primary_tone=ToneAssessment(
                    tone=ToneLabel.NEUTRAL,
                    confidence=ConfidenceLevel.LOW,
                ),
                secondary_tones=[
                    ToneAssessment(tone=ToneLabel.DIRECT, confidence=ConfidenceLevel.LOW)
                ],
                emotional_signals=[
                    EmotionalSignalItem(
                        emotion=EmotionLabel.NEUTRAL,
                        intensity=IntensityLevel.SUBTLE,
                        confidence=ConfidenceLevel.LOW,
                        evidence=text.strip(),
                    )
                ],
                communication_quality=CommunicationQuality(
                    politeness=PolitenessAssessment(
                        level=PolitenessLevel.MODERATE,
                        note="No impolite wording is present, though brevity can feel abrupt without context.",
                    ),
                    professionalism=ProfessionalismAssessment(
                        level=ProfessionalismLevel.MODERATE,
                        note="Acceptable in quick chat, though minimal for formal email.",
                    ),
                    assertiveness=AssertivenessAssessment(
                        level=AssertivenessLevel.BALANCED,
                        note="Minimal wording gives little indication of pressure or passivity.",
                    ),
                    clarity=ClarityAssessment(
                        level=ClarityLevel.MODERATE,
                        note="Clear at face value, but lacks background or next steps.",
                    ),
                    conciseness=ConcisenessAssessment(
                        level=ConcisenessLevel.CONCISE,
                        note="Very short message.",
                    ),
                ),
                recipient_perception=RecipientPerception(
                    likely_interpretation=(
                        "Recipients may read this as a quick acknowledgment, or potentially "
                        "as curt depending on prior conversation."
                    ),
                    potential_risks=[
                        "Brevity could be misread as disinterest or terseness in formal settings."
                    ],
                    context_sufficiency=ContextSufficiency.LIMITED,
                    uncertainty_note=(
                        "Message is too short and lacks surrounding conversation context "
                        "for high-confidence tone or emotion inference."
                    ),
                ),
                evidence_phrases=[
                    EvidencePhrase(
                        phrase=text.strip(),
                        signal="brevity / limited context",
                        explanation="Short phrasing provides minimal linguistic cues.",
                    )
                ],
                improvement_suggestions=[
                    "Add a brief greeting or one clarifying sentence if writing to an external or formal recipient."
                ],
                suggested_alternative=None,
                model_used=self.model_name,
                is_mock=self.is_mock,
                usage=None,
            )

        if any(
            kw in lowered
            for kw in (
                "frustrated",
                "unacceptable",
                "still waiting",
                "delay",
                "disappointed",
                "ridiculous",
                "tired of",
                "again",
            )
        ):
            snippet = text.strip()[:80]
            return ToneAnalysisResponse(
                original_text=text,
                summary=(
                    "The message conveys noticeable frustration and urgency, using direct "
                    "language that signals dissatisfaction with a current situation."
                ),
                primary_tone=ToneAssessment(
                    tone=ToneLabel.DIRECT,
                    confidence=ConfidenceLevel.HIGH,
                ),
                secondary_tones=[
                    ToneAssessment(tone=ToneLabel.ASSERTIVE, confidence=ConfidenceLevel.MEDIUM)
                ],
                emotional_signals=[
                    EmotionalSignalItem(
                        emotion=EmotionLabel.FRUSTRATION,
                        intensity=IntensityLevel.MODERATE,
                        confidence=ConfidenceLevel.HIGH,
                        evidence=snippet,
                    ),
                    EmotionalSignalItem(
                        emotion=EmotionLabel.DISAPPOINTMENT,
                        intensity=IntensityLevel.SUBTLE,
                        confidence=ConfidenceLevel.MEDIUM,
                        evidence=snippet,
                    ),
                ],
                communication_quality=CommunicationQuality(
                    politeness=PolitenessAssessment(
                        level=PolitenessLevel.LOW,
                        note="Direct expression of dissatisfaction reduces warmth.",
                    ),
                    professionalism=ProfessionalismAssessment(
                        level=ProfessionalismLevel.MODERATE,
                        note="States the issue clearly, though softening the phrasing would improve workplace tone.",
                    ),
                    assertiveness=AssertivenessAssessment(
                        level=AssertivenessLevel.ASSERTIVE,
                        note="Firmly communicates expectations without personal insults.",
                    ),
                    clarity=ClarityAssessment(
                        level=ClarityLevel.CLEAR,
                        note="The core concern is unmistakable.",
                    ),
                    conciseness=ConcisenessAssessment(
                        level=ConcisenessLevel.BALANCED,
                        note="Focused on the issue without excessive filler.",
                    ),
                ),
                recipient_perception=RecipientPerception(
                    likely_interpretation=(
                        "The recipient will likely recognize urgency and dissatisfaction "
                        "and feel pressured to respond quickly."
                    ),
                    potential_risks=[
                        "May put the recipient on the defensive if not paired with a constructive next step."
                    ],
                    context_sufficiency=ContextSufficiency.SUFFICIENT,
                    uncertainty_note=None,
                ),
                evidence_phrases=[
                    EvidencePhrase(
                        phrase=snippet,
                        signal="frustration / directness",
                        explanation="Phrasing highlights unmet expectations or repeated delays.",
                    )
                ],
                improvement_suggestions=[
                    "Acknowledge the shared goal and state the specific action or timeline needed.",
                    "Replace charged phrasing with neutral, outcome-focused wording.",
                ],
                suggested_alternative=(
                    "I wanted to follow up on this as the delay is impacting our timeline. "
                    "Could you please share an updated status and expected completion time?"
                ),
                model_used=self.model_name,
                is_mock=self.is_mock,
                usage=None,
            )

        if any(
            kw in lowered
            for kw in (
                "deadline",
                "by eod",
                "by friday",
                "by monday",
                "need this",
                "cannot",
                "won't be able",
                "not possible",
                "action required",
                "please send",
            )
        ):
            snippet = text.strip()[:80]
            return ToneAnalysisResponse(
                original_text=text,
                summary=(
                    "The message is direct, clear, and assertive, setting expectations "
                    "firmly without sounding hostile or rude."
                ),
                primary_tone=ToneAssessment(
                    tone=ToneLabel.DIRECT,
                    confidence=ConfidenceLevel.HIGH,
                ),
                secondary_tones=[
                    ToneAssessment(tone=ToneLabel.PROFESSIONAL, confidence=ConfidenceLevel.HIGH),
                    ToneAssessment(tone=ToneLabel.ASSERTIVE, confidence=ConfidenceLevel.MEDIUM),
                ],
                emotional_signals=[
                    EmotionalSignalItem(
                        emotion=EmotionLabel.CONFIDENCE,
                        intensity=IntensityLevel.MODERATE,
                        confidence=ConfidenceLevel.MEDIUM,
                        evidence=snippet,
                    ),
                    EmotionalSignalItem(
                        emotion=EmotionLabel.NEUTRAL,
                        intensity=IntensityLevel.SUBTLE,
                        confidence=ConfidenceLevel.MEDIUM,
                        evidence=None,
                    ),
                ],
                communication_quality=CommunicationQuality(
                    politeness=PolitenessAssessment(
                        level=PolitenessLevel.MODERATE,
                        note="Matter-of-fact and respectful; directness is not impolite.",
                    ),
                    professionalism=ProfessionalismAssessment(
                        level=ProfessionalismLevel.HIGH,
                        note="Task-focused, clear, and appropriate for workplace communication.",
                    ),
                    assertiveness=AssertivenessAssessment(
                        level=AssertivenessLevel.ASSERTIVE,
                        note="Communicates boundaries or timelines clearly without aggression.",
                    ),
                    clarity=ClarityAssessment(
                        level=ClarityLevel.CLEAR,
                        note="Expectations and constraints are easy to understand.",
                    ),
                    conciseness=ConcisenessAssessment(
                        level=ConcisenessLevel.CONCISE,
                        note="Gets straight to the point.",
                    ),
                ),
                recipient_perception=RecipientPerception(
                    likely_interpretation=(
                        "The recipient will likely view this as efficient, clear, and "
                        "focused on getting things done."
                    ),
                    potential_risks=[
                        "In high-sensitivity contexts, adding a brief polite opener can soften the directness."
                    ],
                    context_sufficiency=ContextSufficiency.SUFFICIENT,
                    uncertainty_note=None,
                ),
                evidence_phrases=[
                    EvidencePhrase(
                        phrase=snippet,
                        signal="directness / clarity",
                        explanation="States concrete expectations or boundaries concisely.",
                    )
                ],
                improvement_suggestions=[
                    "Optionally add a brief appreciative phrase if writing to a new stakeholder."
                ],
                suggested_alternative=None,
                model_used=self.model_name,
                is_mock=self.is_mock,
                usage=None,
            )

        if any(
            kw in lowered
            for kw in (
                "thank",
                "appreciate",
                "happy to",
                "glad",
                "please",
                "best regards",
                "looking forward",
                "great job",
            )
        ):
            snippet = text.strip()[:80]
            return ToneAnalysisResponse(
                original_text=text,
                summary=(
                    "The message has a warm, professional, and courteous tone that builds "
                    "rapport while communicating clearly."
                ),
                primary_tone=ToneAssessment(
                    tone=ToneLabel.PROFESSIONAL,
                    confidence=ConfidenceLevel.HIGH,
                ),
                secondary_tones=[
                    ToneAssessment(tone=ToneLabel.FRIENDLY, confidence=ConfidenceLevel.HIGH),
                    ToneAssessment(tone=ToneLabel.DIPLOMATIC, confidence=ConfidenceLevel.MEDIUM),
                ],
                emotional_signals=[
                    EmotionalSignalItem(
                        emotion=EmotionLabel.HAPPINESS,
                        intensity=IntensityLevel.SUBTLE,
                        confidence=ConfidenceLevel.MEDIUM,
                        evidence=snippet,
                    ),
                    EmotionalSignalItem(
                        emotion=EmotionLabel.CONFIDENCE,
                        intensity=IntensityLevel.SUBTLE,
                        confidence=ConfidenceLevel.MEDIUM,
                        evidence=snippet,
                    ),
                ],
                communication_quality=CommunicationQuality(
                    politeness=PolitenessAssessment(
                        level=PolitenessLevel.HIGH,
                        note="Courteous phrasing and appreciative language.",
                    ),
                    professionalism=ProfessionalismAssessment(
                        level=ProfessionalismLevel.HIGH,
                        note="Well-suited for colleagues, clients, and stakeholders.",
                    ),
                    assertiveness=AssertivenessAssessment(
                        level=AssertivenessLevel.BALANCED,
                        note="Respectful and collaborative without being passive.",
                    ),
                    clarity=ClarityAssessment(
                        level=ClarityLevel.CLEAR,
                        note="Message intent is easy to follow.",
                    ),
                    conciseness=ConcisenessAssessment(
                        level=ConcisenessLevel.BALANCED,
                        note="Appropriate detail without unnecessary length.",
                    ),
                ),
                recipient_perception=RecipientPerception(
                    likely_interpretation=(
                        "The recipient is likely to feel respected and perceive the sender "
                        "as collaborative and approachable."
                    ),
                    potential_risks=[],
                    context_sufficiency=ContextSufficiency.SUFFICIENT,
                    uncertainty_note=None,
                ),
                evidence_phrases=[
                    EvidencePhrase(
                        phrase=snippet,
                        signal="warmth / professionalism",
                        explanation="Polite expressions reinforce a constructive tone.",
                    )
                ],
                improvement_suggestions=[
                    "No major changes needed; the tone is well-balanced for professional use."
                ],
                suggested_alternative=None,
                model_used=self.model_name,
                is_mock=self.is_mock,
                usage=None,
            )

        snippet = text.strip()[:80]
        return ToneAnalysisResponse(
            original_text=text,
            summary=(
                "The message uses a neutral, informational tone with no strong emotional "
                "markers."
            ),
            primary_tone=ToneAssessment(
                tone=ToneLabel.NEUTRAL,
                confidence=ConfidenceLevel.MEDIUM,
            ),
            secondary_tones=[],
            emotional_signals=[
                EmotionalSignalItem(
                    emotion=EmotionLabel.NEUTRAL,
                    intensity=IntensityLevel.SUBTLE,
                    confidence=ConfidenceLevel.MEDIUM,
                    evidence=snippet,
                )
            ],
            communication_quality=CommunicationQuality(
                politeness=PolitenessAssessment(
                    level=PolitenessLevel.MODERATE,
                    note="Neutral, matter-of-fact wording.",
                ),
                professionalism=ProfessionalismAssessment(
                    level=ProfessionalismLevel.MODERATE,
                    note="Appropriate for standard informational updates.",
                ),
                assertiveness=AssertivenessAssessment(
                    level=AssertivenessLevel.BALANCED,
                    note="Neither passive nor forceful.",
                ),
                clarity=ClarityAssessment(
                    level=ClarityLevel.CLEAR,
                    note="Communicates its point straightforwardly.",
                ),
                conciseness=ConcisenessAssessment(
                    level=ConcisenessLevel.BALANCED,
                    note="Reasonable length for the content.",
                ),
            ),
            recipient_perception=RecipientPerception(
                likely_interpretation=(
                    "The recipient will likely read this as a straightforward, objective "
                    "statement or update."
                ),
                potential_risks=[],
                context_sufficiency=ContextSufficiency.SUFFICIENT,
                uncertainty_note=None,
            ),
            evidence_phrases=[
                EvidencePhrase(
                    phrase=snippet,
                    signal="neutrality",
                    explanation="Even, factual phrasing without strong emotional qualifiers.",
                )
            ],
            improvement_suggestions=[
                "Add a brief greeting or call to action if you want a warmer or more directive close."
            ],
            suggested_alternative=None,
            model_used=self.model_name,
            is_mock=self.is_mock,
            usage=None,
        )

    @staticmethod
    def _ensure_sentence(text: str) -> str:
        if not text:
            return ""
        capitalized = text[0].upper() + text[1:]
        if capitalized[-1] not in ".!?":
            capitalized += "."
        return capitalized
