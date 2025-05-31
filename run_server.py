#!/usr/bin/env python3
"""Startup script for the Realtime Form Filler server."""
import contextlib
import os
import sys
from pathlib import Path


def check_environment() -> bool:
    """Check if environment is properly configured."""
    # Check if .env file exists or OPENAI_API_KEY is set
    env_file = Path(".env")
    if env_file.exists() or "OPENAI_API_KEY" in os.environ:
        pass
    else:
        return False

    # Check if required files exist
    required_files = ["main.py", "form_state.py", "form_data.json"]
    return all(Path(file).exists() for file in required_files)


def check_dependencies() -> bool:
    """Check if required dependencies are available."""
    try:
        import fastapi
        import fastrtc
        import numpy as np
        import openai
        import uvicorn
    except ImportError:
        return False

    # Check optional dependencies
    with contextlib.suppress(ImportError):
        pass

    with contextlib.suppress(ImportError):
        pass

    return True


def main() -> None:
    """Main startup function."""
    if not check_environment():
        sys.exit(1)

    if not check_dependencies():
        sys.exit(1)

    try:
        pass
        # stream.ui.launch(server_port=7860)
       # uvicorn.run(
        #    "main:app",
         #   host="0.0.0.0",
          #  port=8000,
           # reload=True,
       #     log_level="info"
       # )
    except KeyboardInterrupt:
        pass
    except Exception:
        sys.exit(1)


if __name__ == "__main__":
    main()
