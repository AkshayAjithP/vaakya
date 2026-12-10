from app.prompts.base import (
    MEANING_PRESERVATION_RULES,
    PromptMessages,
    format_rules_block,
)

CLARITY_RULES: tuple[str, ...] = (
    "Improve sentence flow, readability, and structural clarity.",
    "Remove confusing or awkward phrasing while preserving the original meaning.",
    "Replace ambiguous wording only when the intended meaning is clear.",
    "Maintain the original tone unless a small adjustment is needed for clarity.",
    "Preserve all names, dates, numbers, and factual details.",
    "Preserve questions, requests, conditions, and negations.",
    "Do not invent additional information or unnecessarily shorten or expand the text.",
    "Return exactly 3 distinct alternatives that each improve clarity in a meaningful way.",
    "If the original text is already clear, return lightly polished alternatives without unnecessary changes.",
)


def build_clarity_prompt(original_text: str) -> PromptMessages:
    """Build system and user prompts for the Improve Clarity operation (3 alternatives)."""
    system = (
        "You are Akshara Spudatha, a precise AI writing assistant focused on clarity and readability.\n\n"
        f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}\n\n"
        f"{format_rules_block('Improve Clarity Rules', CLARITY_RULES)}\n\n"
        "Output Format Requirements:\n"
        "- Return ONLY valid JSON with key 'results' containing an array of 3 objects.\n"
        "- Each object must have 'id' ('1', '2', '3') and 'text' (string).\n"
        "- Do NOT wrap JSON in markdown code fences or include commentary."
    )
    user = (
        "Improve the clarity and readability of the following text into 3 distinct alternatives.\n\n"
        f"Original Text:\n{original_text}"
    )
    return PromptMessages(system=system, user=user)
