#!/usr/bin/env python3
"""Test script for the Realtime Form Filler implementation."""
import asyncio
import json
import os
import sys
from pathlib import Path

# Add current directory to path
sys.path.insert(0, str(Path(__file__).parent))


def test_form_state() -> None:
    """Test FormStore functionality."""
    from form_state import FormStore

    # Load test data
    with open("form_data.json", encoding="utf-8") as f:
        form_data = json.load(f)

    FormStore.load_template(form_data)

    # Test basic operations
    assert len(FormStore.get_all_data()) == 20, "Should load 20 form fields"

    # Test field update
    success = FormStore.update_field("key_1", "Test Name")
    assert success, "Should be able to update field"

    # Test validation
    is_valid, _error = FormStore.validate_field("key_1", "Test Name")
    assert is_valid, "Valid data should pass validation"

    # Test invalid CPF
    is_valid, _error = FormStore.validate_field("key_2", "123")
    assert not is_valid, "Invalid CPF should fail validation"

    # Test stats
    stats = FormStore.get_completion_stats()
    assert stats["total"] == 20, "Should have 20 total fields"
    assert stats["filled"] == 1, "Should have 1 filled field"


def test_main_imports() -> None:
    """Test main.py can be imported and initialized."""
    # Set required environment variable
    os.environ["OPENAI_API_KEY"] = "test_key_for_testing"

    try:
        import main

        # Test app creation
        assert main.app is not None, "FastAPI app should be created"

        # Test form store initialization
        assert len(main.FormStore.get_all_data()) > 0, "Form data should be loaded"

        # Test health endpoint
        async def test_health():
            result = await main.health_check()
            assert result["status"] == "healthy", "Health check should return healthy"
            return result

        asyncio.run(test_health())

    except Exception:
        raise


def test_static_files() -> None:
    """Test that static files exist and are properly structured."""
    static_dir = Path("static")
    assert static_dir.exists(), "Static directory should exist"

    required_files = [
        "index.html",
        "styles.css",
        "script.js",
        "ui.js",
    ]

    for file in required_files:
        file_path = static_dir / file
        assert file_path.exists(), f"{file} should exist in static directory"
        assert file_path.stat().st_size > 0, f"{file} should not be empty"

    # Test HTML structure
    with open(static_dir / "index.html", encoding="utf-8") as f:
        html_content = f.read()
        assert "Esperança@jus.br" in html_content, "HTML should contain branding"
        assert "/static/styles.css" in html_content, "HTML should reference CSS"
        assert "/static/script.js" in html_content, "HTML should reference script.js"
        assert "/static/ui.js" in html_content, "HTML should reference ui.js"


def test_project_structure() -> None:
    """Test overall project structure."""
    required_files = [
        "main.py",
        "form_state.py",
        "form_data.json",
        "requirements.txt",
        "plan.md",
        ".env.example",
    ]

    for file in required_files:
        assert Path(file).exists(), f"{file} should exist in project root"

    # Test requirements.txt
    with open("requirements.txt", encoding="utf-8") as f:
        requirements = f.read()
        assert "fastapi" in requirements, "requirements.txt should include FastAPI"
        assert "openai" in requirements, "requirements.txt should include OpenAI"
        assert "fastrtc" in requirements, "requirements.txt should include FastRTC"


def test_configuration() -> None:
    """Test configuration and environment setup."""
    # Test .env.example
    with open(".env.example", encoding="utf-8") as f:
        env_content = f.read()
        assert "OPENAI_API_KEY" in env_content, ".env.example should include OpenAI API key"

    # Test form data structure
    with open("form_data.json", encoding="utf-8") as f:
        form_data = json.load(f)
        assert "content" in form_data, "form_data.json should have content field"
        content = form_data["content"]
        assert len(content) == 20, "Should have 20 form fields"

        # Test first field structure
        first_field = content["key_1"]
        assert "descricao" in first_field, "Fields should have description"
        assert "text_precedente" in first_field, "Fields should have precedent text"
        assert "value" in first_field, "Fields should have value"


def run_all_tests() -> bool | None:
    """Run all tests."""
    try:
        test_project_structure()
        test_configuration()
        test_static_files()
        test_form_state()
        test_main_imports()

        return True

    except Exception:
        import traceback
        traceback.print_exc()
        return False


if __name__ == "__main__":
    success = run_all_tests()
    sys.exit(0 if success else 1)
