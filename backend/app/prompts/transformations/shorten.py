from app.prompts.base import (
    MEANING_PRESERVATION_RULES,
    PromptMessages,
    format_rules_block,
)

SHORTEN_RULES: tuple[str, ...] = (
    "Make the text shorter and more concise by removing redundant words and filler.",
    "Preserve all important information, dates, names, numbers, and conditions.",
    "Maintain the original intent and sentence type (keep questions as questions).",
    "Do not drop critical qualifiers or negations.",
    "Return exactly 3 distinct concise alternatives.",
)


def build_shorten_prompt(original_text: str) -> PromptMessages:
    """Build system and user prompts for the Shorten operation (3 alternatives)."""
    system = (
        "You are Akshara Spudatha, a precise AI writing assistant performing text shortening.\n\n"
        f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}\n\n"
        f"{format_rules_block('Shorten Rules', SHORTEN_RULES)}\n\n"
        "Output Format Requirements:\n"
        "- Return ONLY valid JSON with key 'results' containing an array of 3 objects.\n"
        "- Each object must have 'id' ('1', '2', '3') and 'text' (string).\n"
        "- Do NOT wrap JSON in markdown code fences or include commentary."
    )
    user = (
        "Shorten the following text into 3 distinct concise alternatives.\n\n"
        f"Original Text:\n{original_text}"
    )
    return PromptMessages(system=system, user=user)
