from typing import Any
from app.prompts.base import PromptMessages
from app.prompts.transformations.clarity import build_clarity_prompt
from app.prompts.transformations.custom import build_custom_prompt
from app.prompts.transformations.expand import build_expand_prompt
from app.prompts.transformations.rephrase import build_rephrase_prompt
from app.prompts.transformations.shorten import build_shorten_prompt
from app.schemas.transformations import (
    OPERATION_EXPECTED_COUNT,
    TransformationOperation,
)


def build_transformation_prompt(
    original_text: str,
    operation: TransformationOperation,
    instructions: str | None = None,
) -> PromptMessages:
    """Dispatch to the prompt builder for the requested transformation operation."""
    if operation == TransformationOperation.REPHRASE:
        return build_rephrase_prompt(original_text)
    if operation == TransformationOperation.SHORTEN:
        return build_shorten_prompt(original_text)
    if operation == TransformationOperation.EXPAND:
        return build_expand_prompt(original_text)
    if operation == TransformationOperation.IMPROVE_CLARITY:
        return build_clarity_prompt(original_text)
    if operation == TransformationOperation.CUSTOM:
        if not instructions or not instructions.strip():
            raise ValueError("Custom instructions are required for the 'custom' operation.")
        return build_custom_prompt(original_text, instructions.strip())
    raise ValueError(f"Unsupported transformation operation: {operation}")


def build_transformation_json_schema(operation: TransformationOperation) -> dict[str, Any]:
    """Build strict JSON Schema for OpenRouter structured transformation outputs."""
    expected_count = OPERATION_EXPECTED_COUNT[operation]
    return {
        "name": f"akshara_spudatha_transform_{operation.value}",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "results": {
                    "type": "array",
                    "minItems": expected_count,
                    "maxItems": expected_count,
                    "items": {
                        "type": "object",
                        "properties": {
                            "id": {"type": "string"},
                            "text": {"type": "string"},
                        },
                        "required": ["id", "text"],
                        "additionalProperties": False,
                    },
                }
            },
            "required": ["results"],
            "additionalProperties": False,
        },
    }
