from typing import Any
from app.prompts.base import PromptMessages, format_rules_block
from app.schemas.explanations import EXPLANATION_CATEGORIES

EXPLANATION_RULES: tuple[str, ...] = (
    "Compare the Original Text and Corrected Text carefully.",
    "Explain ONLY actual changes that occurred between Original Text and Corrected Text.",
    "Do NOT invent grammatical errors that were not corrected.",
    "Do NOT report unchanged text segments as corrected.",
    "Do NOT claim stylistic preferences are strict grammar rules; clearly distinguish grammatical errors from optional writing improvements.",
    "Keep each explanation accurate, concise, and educational.",
    "Include an optional short grammar or writing rule when genuinely applicable, or null if not needed.",
    "If no meaningful corrections were made, return an empty explanations array [].",
)


def build_explanation_prompt(original_text: str, corrected_text: str) -> PromptMessages:
    """Build system and user prompts for explaining grammar corrections."""
    categories_str = ", ".join(EXPLANATION_CATEGORIES)
    system = (
        "You are Akshara Spudatha, a precise linguistic and grammar educator.\n"
        "Your task is to explain the specific corrections made between the Original Text and Corrected Text.\n\n"
        f"{format_rules_block('Explanation Rules', EXPLANATION_RULES)}\n\n"
        f"Allowed Categories: {categories_str}\n\n"
        "Output Format Requirements:\n"
        "- Return ONLY valid JSON with key 'explanations' containing an array of objects.\n"
        "- Each object must have: 'original' (string), 'corrected' (string), 'category' (string), 'explanation' (string), and 'rule' (string or null).\n"
        "- Do NOT wrap JSON in markdown code fences or include commentary."
    )

    user = (
        "Explain the corrections made between the Original Text and Corrected Text.\n\n"
        f"Original Text:\n{original_text}\n\n"
        f"Corrected Text:\n{corrected_text}"
    )
    return PromptMessages(system=system, user=user)


def build_explanation_json_schema() -> dict[str, Any]:
    """Build strict JSON Schema for OpenRouter structured explanation outputs."""
    return {
        "name": "akshara_spudatha_explanations",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "explanations": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "original": {"type": "string"},
                            "corrected": {"type": "string"},
                            "category": {
                                "type": "string",
                                "enum": list(EXPLANATION_CATEGORIES),
                            },
                            "explanation": {"type": "string"},
                            "rule": {"type": ["string", "null"]},
                        },
                        "required": [
                            "original",
                            "corrected",
                            "category",
                            "explanation",
                            "rule",
                        ],
                        "additionalProperties": False,
                    },
                }
            },
            "required": ["explanations"],
            "additionalProperties": False,
        },
    }
