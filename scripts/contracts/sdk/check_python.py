"""Compile Python documentation examples without executing them or importing the SDK."""
import ast
import importlib.metadata
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import textwrap

ROOT = Path(__file__).resolve().parents[3] / "skills/longbridge"
DOCS = ROOT / "references/python-sdk"

sys.path.insert(0, str(ROOT / "scripts"))
from sdk_fields import missing_fields


def check_calls(body: str) -> None:
    """Check conditions that the SDK's Optional annotations alone cannot express."""
    for node in ast.walk(ast.parse(body)):
        if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Attribute):
            continue
        if node.func.attr == "trades":
            count = ast.literal_eval(node.args[1])
            if type(count) is not int or not 1 <= count <= 1000:
                raise ValueError("Invalid trade count")
        if node.func.attr != "submit_order":
            continue
        args = {kw.arg: kw.value for kw in node.keywords if kw.arg is not None and
                not (isinstance(kw.value, ast.Constant) and kw.value.value is None)}
        missing = missing_fields(args["order_type"].attr, args["time_in_force"].attr, set(args),
                                 limit_depth_level=ast.literal_eval(args.get("limit_depth_level", ast.Constant(0))))
        if missing:
            raise ValueError(f"Order example lacks {sorted(missing)}")


def examples(doc: Path) -> str:
    source = doc.read_text(encoding="utf-8")
    context = {"content-context": "ContentContext", "trade-context": "TradeContext"}.get(doc.stem, "QuoteContext")
    lines = ["from longbridge.openapi import *", "from datetime import date, datetime, timedelta",
             "from decimal import Decimal", "import asyncio"]
    blocks = list(re.finditer(r"^```python\n(.+?)^```[ ]*$", source, re.MULTILINE | re.DOTALL))
    if not blocks:
        raise ValueError(f"No examples in {doc}")
    for block in blocks:
        body = block[1]
        start = source.count("\n", 0, block.start()) + 1
        check_calls(body)
        prefix = "async " if "await " in body and "async def " not in body else ""
        lines.append(f"{prefix}def line_{start}(ctx: {context}, config: Config, oauth: OAuth) -> None:")
        lines.append(textwrap.indent(body, "    "))
    # The SDK defines PushOrderChanged.executed_quantity independently of Order.quantity.
    for event, setter, fields in re.findall(r"^\| .(Push\w+).\s*\| .(set_on_\w+).\s*\| ([^|]+)\|", source, re.M):
        client = "TradeContext" if event == "PushOrderChanged" else "QuoteContext"
        lines.append(f"def fields_{event}(client: {client}, event: {event}) -> None:")
        lines.append(f"    _ = client.{setter}")
        for field in re.findall(r"\x60(\w+)(?:: .+?)?\x60", fields):
            lines.append(f"    _ = event.{field}")
    print(f"{doc.name}: {len(blocks)} blocks", flush=True)
    return "\n".join(lines)


def main() -> None:
    print("longbridge", importlib.metadata.version("longbridge"))
    with tempfile.TemporaryDirectory() as temp:
        fields = Path(temp, "sdk_fields.py")
        fields.write_bytes((ROOT / "scripts" / fields.name).read_bytes())
        files = [fields.name]
        for doc in sorted(DOCS.glob("*.md")):
            path = Path(temp, "examples_" + doc.stem.replace("-", "_") + ".py")
            path.write_text(examples(doc), encoding="utf-8")
            files.append(path.name)
        subprocess.run([sys.executable, "-m", "mypy", "--check-untyped-defs", "--allow-redefinition",
                        "--show-error-context", *files], cwd=temp, check=True)


if __name__ == "__main__":
    main()
