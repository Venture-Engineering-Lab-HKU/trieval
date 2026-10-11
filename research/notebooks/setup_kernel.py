"""Install the notebook dependencies and register the project's Jupyter kernel."""

from pathlib import Path
import shutil
import subprocess


def main():
    root = Path(__file__).resolve().parents[2]
    uv = shutil.which("uv")
    if not uv:
        raise SystemExit("Install uv, then run this setup script again.")

    python = root / ".venv/bin/python"
    if not python.exists():
        subprocess.run([uv, "venv", "--python", "3.12", str(root / ".venv")], check=True)

    subprocess.run(
        [uv, "pip", "install", "--python", str(python),
         "-r", str(root / "research/notebooks/requirements.txt")],
        check=True,
    )
    subprocess.run(
        [str(python), "-m", "ipykernel", "install", "--user",
         "--name", "trieval-evaluation", "--display-name", "Trieval evaluation (.venv)"],
        check=True,
    )
    print("Ready. Select 'Trieval evaluation (.venv)', restart the kernel, and run all cells.")


if __name__ == "__main__":
    main()
