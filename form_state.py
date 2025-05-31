import copy
import json
import threading
from typing import Any
from loguru import logger  # Import logger if not already imported

class FormStore:
    """Thread-safe in-memory form data store for retirement form management."""

    _data: dict[str, Any] = {}
    _template: dict[str, Any] = {}
    _lock = threading.Lock()

    @classmethod
    def load_template(cls, template: dict) -> None:
        """Load form template structure from form_data.json.

        Args:
            template: Dictionary containing form field definitions
        """
        with cls._lock:
            cls._template = copy.deepcopy(template)  # ✅ Fixed
            # Extract the 'content' field which contains the actual form fields
            if "content" in template:
                form_fields = template["content"]
                cls._data = {}
                for key, field_data in form_fields.items():
                    cls._data[key] = {
                        "descricao": field_data.get("descricao", ""),
                        "text_precedente": field_data.get("text_precedente", ""),
                        "value": field_data.get("value", ""),
                    }
            else:
                # Fallback for direct field structure
                cls._data = {k: {**v, "value": v.get("value", "")} for k, v in template.items()}

    @classmethod
    def get_field(cls, field_key: str) -> dict[str, Any] | None:
        """Get specific field data.

        Args:
            field_key: The key of the field to retrieve

        Returns:
            Dict containing field data or None if not found
        """
        with cls._lock:
            return copy.deepcopy(cls._data.get(field_key, {})) if field_key in cls._data else None  # ✅ Fixed

    @classmethod
    def get_all_data(cls) -> dict[str, Any]:
        """Get complete form data.

        Returns:
            Dictionary containing all form fields and their current values.
        """
        with cls._lock:
            return copy.deepcopy(cls._data)  # ✅ This was already correct

    # ... rest of the methods remain the same

    @classmethod
    def update_field(cls, field_key: str, new_value: str) -> bool:
        """Update a specific field value with validation.

        Args:
            field_key: The key of the field to update (e.g., 'key_1')
            new_value: The new value to set

        Returns:
            bool: True if update was successful, False otherwise
        """
        with cls._lock:
            if field_key not in cls._data:
                return False

            # Basic validation - can be extended
            if new_value is None:
                new_value = ""

            cls._data[field_key]["value"] = str(new_value).strip()
            return True

    @classmethod
    def get_form_summary(cls) -> str:
        """Get JSON summary for AI context.

        Returns:
            JSON string containing form structure for OpenAI context
        """


        with cls._lock:
            logger.info(f"Creating form summary with {len(cls._data)} fields: {list(cls._data.keys())}")
            summary = {}
            for key, field in cls._data.items():
                summary[key] = {
                    "field_key": key,  # Make it clear to AI which key to use
                    "descricao": field["descricao"],
                    "valor_atual": field["value"] or "(vazio)",
                    "orientacao": field.get("text_precedente", ""),
                }
            result = json.dumps(summary, ensure_ascii=False, indent=2)
            logger.info(f"Form summary created with {len(summary)} fields")
            return result

    @classmethod
    def get_completion_stats(cls) -> dict[str, int]:
        """Get form completion statistics.

        Returns:
            Dictionary with total, filled, and empty field counts
        """
        with cls._lock:
            total = len(cls._data)
            filled = sum(1 for item in cls._data.values()
                        if item.get("value") and str(item["value"]).strip())
            return {
                "total": total,
                "filled": filled,
                "empty": total - filled,
                "completion_percentage": int(filled / total * 100) if total > 0 else 0,
            }

    @classmethod
    def validate_field(cls, field_key: str, value: str) -> tuple[bool, str]:
        """Validate field value according to field type and requirements.

        Args:
            field_key: The field to validate
            value: The value to validate

        Returns:
            Tuple of (is_valid, error_message)
        """
        if field_key not in cls._data:
            return False, f"Campo {field_key} não encontrado"

        field = cls._data[field_key]
        field_desc = field.get("descricao", "").lower()

        # Basic validation rules based on field description
        if not value or not value.strip():
            return True, ""  # Allow empty values for now

        value = value.strip()

        # CPF validation
        if "cpf" in field_desc:
            # Remove common formatting
            cpf_digits = "".join(filter(str.isdigit, value))
            if len(cpf_digits) != 11:
                return False, "CPF deve conter 11 dígitos"

        # Date validation (basic)
        elif "data" in field_desc or "nascimento" in field_desc:
            # Check for date patterns
            import re
            date_pattern = r"\d{1,2}/\d{1,2}/\d{4}"
            if not re.match(date_pattern, value):
                return False, "Data deve estar no formato DD/MM/AAAA"

        # Email validation
        elif "e-mail" in field_desc or "email" in field_desc:
            import re
            email_pattern = r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$"
            if not re.match(email_pattern, value):
                return False, "E-mail deve ter formato válido"

        # Phone validation
        elif "telefone" in field_desc:
            phone_digits = "".join(filter(str.isdigit, value))
            if len(phone_digits) < 10 or len(phone_digits) > 11:
                return False, "Telefone deve conter 10 ou 11 dígitos"

        return True, ""

    @classmethod
    def reset_form(cls) -> None:
        """Reset all form fields to empty values."""
        with cls._lock:
            for field in cls._data.values():
                field["value"] = ""

    @classmethod
    def export_for_pdf(cls) -> dict[str, str]:
        """Export form data in format suitable for PDF generation.

        Returns:
            Dictionary with field descriptions and values for PDF export
        """
        with cls._lock:
            export_data = {}
            for field in cls._data.values():
                export_data[field["descricao"]] = field["value"] or "(não informado)"
            return export_data

    @classmethod
    def get_empty_fields(cls) -> list[str]:
        """Get list of field keys that are currently empty.

        Returns:
            List of field keys that have no value
        """
        with cls._lock:
            return [key for key, field in cls._data.items()
                   if not field.get("value") or not str(field["value"]).strip()]

    @classmethod
    def get_filled_fields(cls) -> list[str]:
        """Get list of field keys that have values.

        Returns:
            List of field keys that have values
        """
        with cls._lock:
            return [key for key, field in cls._data.items()
                   if field.get("value") and str(field["value"]).strip()]
