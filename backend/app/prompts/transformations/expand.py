from app.prompts.base import (
    MEANING_PRESERVATION_RULES,
    PromptMessages,
    format_rules_block,
)

EXPAND_RULES: tuple[str, ...] = (
    "Elaborate on the existing ideas to improve sentence completeness and readability.",
    "Do NOT invent facts, events, dates, numbers, names, or external context.",
    "Do NOT introduce unstated assumptions.",
    "Keep elaboration strictly grounded in the concepts already present in the original text.",
    "If the input lacks enough detail to expand meaningfully, return a clearer, more complete version without inventing details.",
    "Return exactly 2 distinct alternatives.",
)


def build_expand_prompt(original_text: str) -> PromptMessages:
    """Build system and user prompts for the Expand operation (2 alternatives)."""
    system = (
        "You are Akshara Spudatha, a precise AI writing assistant performing careful text expansion.\n\n"
        f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}\n\n"
        f"{format_rules_block('Expand Rules', EXPAND_RULES)}\n\n"
        "Output Format Requirements:\n"
        "- Return ONLY valid JSON with key 'results' containing an array of 2 objects.\n"
        "- Each object must have 'id' ('1', '2') and 'text' (string).\n"
        "- Do NOT wrap JSON in markdown code fences or include commentary."
    )
    user = (
        "Expand the following text into 2 distinct, well-structured alternatives without inventing new facts.\n\n"
        f"Original Text:\n{original_text}"
    )
    return PromptMessages(system=system, user=user)
