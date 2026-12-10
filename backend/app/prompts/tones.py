from app.prompts.base import (
    MEANING_PRESERVATION_RULES,
    PromptMessages,
    format_rules_block,
)
from app.schemas.correction import ToneOption

TONE_INSTRUCTIONS: dict[ToneOption, str] = {
    ToneOption.NATURAL: (
        "Rewrite the text so it sounds natural, fluid, and human-like for everyday communication, "
        "without sounding stiff or overly polished."
    ),
    ToneOption.SIMPLE: (
        "Rewrite the text using clear, simple, and easy-to-understand words and straightforward phrasing."
    ),
    ToneOption.POLITE: (
        "Rewrite the text to be respectful, tactful, and considerate without sounding overly formal or stiff."
    ),
    ToneOption.PROFESSIONAL: (
        "Rewrite the text for clear, polished workplace and business communication."
    ),
    ToneOption.FORMAL: (
        "Rewrite the text using grammatically precise, formal, and official language."
    ),
    ToneOption.CASUAL: (
        "Rewrite the text in a relaxed, conversational, and approachable everyday style."
    ),
    ToneOption.CONCISE: (
        "Rewrite the text to be short and direct by removing unnecessary words while preserving all essential meaning."
    ),
    ToneOption.FRIENDLY: (
        "Rewrite the text to sound warm, approachable, and pleasant."
    ),
}


def build_tone_prompt(
    original_text: str,
    grammar_corrected_text: str,
    tone: ToneOption,
) -> PromptMessages:
    """Build an independent tone-transformation prompt using both original and grammar-corrected text."""
    instruction = TONE_INSTRUCTIONS[tone]

    system_prompt = (
        "You are Akshara Spudatha, an AI writing assistant specializing in tone transformation.\n"
        f"Target Tone: {tone.value}\n"
        f"Tone Instruction: {instruction}\n\n"
        f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}"
    )

    user_prompt = (
        f"Transform the text into the '{tone.value}' tone.\n"
        "Use the grammar-corrected version as the primary baseline while respecting the original intent.\n"
        "Return only the rewritten text without commentary.\n\n"
        f"Original Text:\n{original_text}\n\n"
        f"Grammar-Corrected Text:\n{grammar_corrected_text}"
    )

    return PromptMessages(system=system_prompt, user=user_prompt)
