from typing import Any
from app.prompts.base import MEANING_PRESERVATION_RULES, PromptMessages, format_rules_block
from app.schemas.translation import TargetLanguage

TARGET_LANGUAGE_LABELS: dict[TargetLanguage, str] = {
    TargetLanguage.ENGLISH: "English",
    TargetLanguage.MALAYALAM: "Malayalam (മലയാളം)",
    TargetLanguage.HINDI: "Hindi (हिन्दी)",
    TargetLanguage.MARATHI: "Marathi (मराठी)",
    TargetLanguage.MANGLISH: "Manglish (Malayalam written in English/Roman letters)",
}

STANDARD_TRANSLATION_RULES: tuple[str, ...] = (
    "Automatically detect the source language of the input text.",
    "Preserve the original meaning, intent, and tone (formal or casual).",
    "Produce natural, grammatically correct output in the target language.",
    "Handle idioms and conversational expressions naturally rather than word-for-word when literal phrasing sounds unnatural.",
    "Preserve names, numbers, dates, and important terminology.",
    "Preserve paragraph breaks and sentence structure where appropriate.",
    "Do not add explanations, notes, or extra information.",
)

MANGLISH_TRANSLITERATION_RULES: tuple[str, ...] = (
    "Manglish means Malayalam written using English/Roman characters (NOT an English translation).",
    "Produce natural Malayalam pronunciation using commonly understood Manglish spelling.",
    "Do NOT translate Malayalam into English.",
    "Do NOT output Malayalam Unicode script (മലയാളം) when Manglish is selected — use Roman/English letters only.",
    "If the source text is in English or another language, express its natural Malayalam meaning in Manglish (Romanized Malayalam).",
    "Avoid overly formal or unnatural academic transliteration; preserve conversational expressions and tone (formal or casual).",
    "Do not randomly mix English sentences into Manglish unless the original text uses English words/expressions.",
)

MANGLISH_EXAMPLES: str = (
    "Reference Manglish Examples:\n"
    "- Input: ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല.\n"
    "  Manglish: Njan innu office-il varilla. Enikku sukhamilla.\n"
    "- Input: നിങ്ങൾ എപ്പോൾ വരും?\n"
    "  Manglish: Ningal eppol varum?\n"
    "- Input: എനിക്ക് ഈ ജോലി പൂർത്തിയാക്കണം.\n"
    "  Manglish: Enikku ee joli poorthiyakkanam."
)


def build_translation_prompt(text: str, target_language: TargetLanguage) -> PromptMessages:
    """Build system and user prompts for translation or Manglish transliteration."""
    target_label = TARGET_LANGUAGE_LABELS[target_language]

    if target_language == TargetLanguage.MANGLISH:
        system = (
            "You are Akshara Spudatha, an expert Malayalam-to-Manglish transliteration and translation engine.\n"
            f"Target Output Format: {target_label}\n\n"
            f"{format_rules_block('Manglish Rules', MANGLISH_TRANSLITERATION_RULES)}\n\n"
            f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}\n\n"
            f"{MANGLISH_EXAMPLES}\n\n"
            "Output Format Requirements:\n"
            "- Return ONLY valid JSON with keys 'detected_source_language' (string) and 'translated_text' (string).\n"
            "- Do NOT wrap JSON in markdown code fences or include commentary."
        )
        user = (
            "Detect the source language and convert the following text into natural Manglish "
            "(Malayalam written in English/Roman letters).\n\n"
            f"Source Text:\n{text}"
        )
    else:
        system = (
            "You are Akshara Spudatha, a precise multilingual AI translator.\n"
            f"Target Language: {target_label}\n\n"
            f"{format_rules_block('Translation Rules', STANDARD_TRANSLATION_RULES)}\n\n"
            f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}\n\n"
            "Output Format Requirements:\n"
            "- Return ONLY valid JSON with keys 'detected_source_language' (string) and 'translated_text' (string).\n"
            "- Do NOT wrap JSON in markdown code fences or include commentary."
        )
        user = (
            f"Detect the source language and translate the following text into {target_label}.\n\n"
            f"Source Text:\n{text}"
        )

    return PromptMessages(system=system, user=user)


def build_translation_json_schema() -> dict[str, Any]:
    """Build strict JSON Schema for OpenRouter structured translation output."""
    return {
        "name": "akshara_spudatha_translation",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "detected_source_language": {"type": "string"},
                "translated_text": {"type": "string"},
            },
            "required": ["detected_source_language", "translated_text"],
            "additionalProperties": False,
        },
    }
