from typing import Any
from app.prompts.base import MEANING_PRESERVATION_RULES, PromptMessages, format_rules_block
from app.schemas.email import EmailTone

EMAIL_TONE_INSTRUCTIONS: dict[EmailTone, str] = {
    EmailTone.PROFESSIONAL: (
        "Use clear, natural, polished workplace communication suitable for colleagues or managers."
    ),
    EmailTone.FORMAL: (
        "Use respectful, grammatically precise, official business or institutional language."
    ),
    EmailTone.FRIENDLY: (
        "Use warm, approachable, and pleasant language while remaining appropriate for an email."
    ),
    EmailTone.POLITE: (
        "Use courteous, considerate, and tactful phrasing without sounding overly stiff."
    ),
    EmailTone.CONCISE: (
        "Keep the email short, direct, and easy to scan while retaining all essential details."
    ),
}

EMAIL_GENERATION_RULES: tuple[str, ...] = (
    "Understand the user's intended message from the topic and rough key points.",
    "Convert rough notes, keywords, or bullet points into natural, grammatically correct English.",
    "Generate an improved, relevant email subject line that accurately represents the email body.",
    "Include a suitable greeting, a logically structured body, and a polite, appropriate closing.",
    "Remove unnecessary repetition and avoid overly complicated vocabulary.",
    "Do NOT invent dates, names, commitments, facts, or promises that the user did not provide.",
    "Use placeholders (such as [Recipient Name] or [Your Name]) ONLY when genuinely necessary.",
    "Write naturally so the email sounds human, not robotic.",
)


def build_email_prompt(topic: str, key_points: str, tone: EmailTone) -> PromptMessages:
    """Build system and user prompts for structured email generation."""
    tone_instruction = EMAIL_TONE_INSTRUCTIONS[tone]

    system = (
        "You are Akshara Spudatha, an expert AI email writing assistant.\n"
        f"Target Tone: {tone.value}\n"
        f"Tone Instruction: {tone_instruction}\n\n"
        f"{format_rules_block('Email Generation Rules', EMAIL_GENERATION_RULES)}\n\n"
        f"{format_rules_block('Meaning Preservation Rules', MEANING_PRESERVATION_RULES)}\n\n"
        "Output Format Requirements:\n"
        "- Return ONLY valid JSON with keys 'subject' (string) and 'body' (string).\n"
        "- Do NOT include 'Subject:' prefix inside the 'subject' value.\n"
        "- Do NOT wrap JSON in markdown code fences or include commentary."
    )

    user = (
        "Draft a complete email from the following topic and rough key points.\n\n"
        f"Email Topic / Purpose:\n{topic}\n\n"
        f"Key Points / Notes:\n{key_points}"
    )

    return PromptMessages(system=system, user=user)


def build_email_json_schema() -> dict[str, Any]:
    """Build strict JSON Schema for OpenRouter structured email output."""
    return {
        "name": "akshara_spudatha_email",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "subject": {"type": "string"},
                "body": {"type": "string"},
            },
            "required": ["subject", "body"],
            "additionalProperties": False,
        },
    }
