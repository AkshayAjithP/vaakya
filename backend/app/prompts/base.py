from dataclasses import dataclass

MEANING_PRESERVATION_RULES: tuple[str, ...] = (
    "Preserve the original intent and core message.",
    "Preserve all dates, names, numbers, and factual details exactly.",
    "Preserve important conditions, constraints, and requests.",
    "Do not add assumptions or invent missing information.",
    "Do not change the level of certainty or commitment.",
    "Do not turn a question into a statement or a statement into a question.",
    "Do not turn a polite request into a demand.",
    "If the original text is ambiguous, keep the ambiguity rather than inventing context.",
    "Preserve meaningful paragraph breaks.",
)


@dataclass(frozen=True)
class PromptMessages:
    """Structured system + user prompt pair compatible with chat-completion APIs."""

    system: str
    user: str


def format_rules_block(title: str, rules: tuple[str, ...]) -> str:
    """Format a tuple of rules as a clean numbered block."""
    lines = [f"{idx}. {rule}" for idx, rule in enumerate(rules, start=1)]
    return f"{title}:\n" + "\n".join(lines)
