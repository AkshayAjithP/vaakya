from typing import Any
from app.prompts.base import (
    MEANING_PRESERVATION_RULES,
    PromptMessages,
    format_rules_block,
)
from app.prompts.grammar import GRAMMAR_CORRECTION_RULES
from app.prompts.tones import TONE_INSTRUCTIONS
from app.schemas.correction import ToneOption


def build_batch_correction_prompt(
    original_text: str,
    selected_tones: list[ToneOption],
) -> PromptMessages:
    """
    Build a single-request batch prompt combining:
    - Shared meaning-preservation rules
    - Grammar-only rules & output requirements
    - Selected tone instructions & output requirements
    - Strict JSON output requirements
    """
    tone_section = ""
    if selected_tones:
        tone_lines = [
            f"- {tone.value}: {TONE_INSTRUCTIONS[tone]}"
            for tone in selected_tones
        ]
        tone_section = (
            "\n\nSelected Tone Transformations (generate ONLY these tones, in exact order, "
            "using the grammar-corrected version as baseline while preserving original meaning):\n"
            + "\n".join(tone_lines)
        )
    else:
        tone_section = (
            "\n\nSelected Tone Transformations: None. Return an empty array [] for tone_results."
        )

    system_prompt = (
        "You are Akshara Spudatha, a precise AI grammar correction and writing assistant.\n"
        "You perform two distinct operations in a single structured JSON response:\n"
        "1. grammar_only: Fix grammar, spelling, and punctuation only, without changing style or formality.\n"
        "2. tone_results: Rewrite the text for each requested tone independently.\n\n"
        f"{format_rules_block('Meaning Preservation Rules (CRITICAL)', MEANING_PRESERVATION_RULES)}\n\n"
        f"{format_rules_block('Grammar Only Rules', GRAMMAR_CORRECTION_RULES)}"
        f"{tone_section}\n\n"
        "Output Format Requirements:\n"
        "- Return ONLY valid JSON matching the exact schema.\n"
        "- Do NOT wrap JSON in markdown code fences.\n"
        "- Do NOT include any explanatory text outside the JSON object.\n"
        "- Include ONLY the requested tones in tone_results (no extras, no duplicates)."
    )

    requested_tone_names = [tone.value for tone in selected_tones]
    user_prompt = (
        "Process the following text and return a JSON object with keys "
        "'grammar_only' (string) and 'tone_results' (array of objects with 'tone' and 'corrected_text').\n"
        f"Requested tones: {requested_tone_names if requested_tone_names else '[] (none)'}\n\n"
        f"Original Text:\n{original_text}"
    )

    return PromptMessages(system=system_prompt, user=user_prompt)


def build_correction_json_schema(selected_tones: list[ToneOption]) -> dict[str, Any]:
    """Build a strict JSON Schema for OpenRouter structured outputs."""
    tone_enum = [tone.value for tone in selected_tones]
    tone_item_schema: dict[str, Any] = {
        "type": "object",
        "properties": {
            "tone": (
                {"type": "string", "enum": tone_enum}
                if tone_enum
                else {"type": "string"}
            ),
            "corrected_text": {"type": "string"},
        },
        "required": ["tone", "corrected_text"],
        "additionalProperties": False,
    }

    return {
        "name": "akshara_spudatha_correction",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "grammar_only": {"type": "string"},
                "tone_results": {
                    "type": "array",
                    "items": tone_item_schema,
                    "minItems": len(selected_tones),
                    "maxItems": len(selected_tones),
                },
            },
            "required": ["grammar_only", "tone_results"],
            "additionalProperties": False,
        },
    }
