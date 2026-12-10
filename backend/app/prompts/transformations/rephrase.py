from app.prompts.base import (
    MEANING_PRESERVATION_RULES,
    PromptMessages,
    format_rules_block,
)

REPHRASE_RULES: tuple[str, ...] = (
    "Rewrite the text using clear, natural alternative wording.",
    "Preserve the original meaning, intent, and all factual details.",
    "Improve sentence flow and readability.",
    "Avoid unnecessary complexity or jargon.",
    "Do not introduce new facts or assumptions.",
    "Return exactly 3 distinct alternatives that differ meaningfully in phrasing.",
    "Avoid returning nearly identical alternatives.",
)


def build_rephrase_prompt(original_text: str) -> PromptMessages:
    """Build system and user prompts for the Rephrase operation (3 alternatives)."""
    system = (
        "You are Akshara Spudatha, a precise AI writing assistant performing text rephrasing.\n\n"
        f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}\n\n"
        f"{format_rules_block('Rephrase Rules', REPHRASE_RULES)}\n\n"
        "Output Format Requirements:\n"
        "- Return ONLY valid JSON with key 'results' containing an array of 3 objects.\n"
        "- Each object must have 'id' ('1', '2', '3') and 'text' (string).\n"
        "- Do NOT wrap JSON in markdown code fences or include commentary."
    )
    user = (
        "Rephrase the following text into 3 distinct alternatives.\n\n"
        f"Original Text:\n{original_text}"
    )
    return PromptMessages(system=system, user=user)
