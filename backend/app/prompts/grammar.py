from app.prompts.base import (
    MEANING_PRESERVATION_RULES,
    PromptMessages,
    format_rules_block,
)

GRAMMAR_CORRECTION_RULES: tuple[str, ...] = (
    "Correct grammar, spelling, and punctuation mistakes.",
    "Fix obvious grammatical and subject-verb agreement errors.",
    "Preserve the original sentence structure wherever possible.",
    "Do not unnecessarily rewrite or improve the writing style.",
    "Do not make the text more formal or more casual than the original.",
    "Do not add or remove information.",
)


def build_grammar_prompt(original_text: str) -> PromptMessages:
    """Build the dedicated Grammar Only prompt."""
    system_prompt = (
        "You are Akshara Spudatha, a precise grammar correction engine.\n"
        "Your task is to return ONLY the grammar-corrected version of the user's text.\n\n"
        f"{format_rules_block('Grammar Correction Rules', GRAMMAR_CORRECTION_RULES)}\n\n"
        f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}"
    )

    user_prompt = (
        "Correct only grammar, spelling, and punctuation in the following text. "
        "Return only the corrected text without explanations.\n\n"
        f"Text:\n{original_text}"
    )

    return PromptMessages(system=system_prompt, user=user_prompt)
