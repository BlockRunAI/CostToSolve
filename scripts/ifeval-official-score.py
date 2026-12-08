#!/usr/bin/env python3
"""Score one IFEval response with the pinned upstream strict evaluator."""

import json
import sys
from pathlib import Path


def main() -> None:
    payload = json.load(sys.stdin)
    upstream_root = Path(payload["ifevalRoot"]).resolve()
    sys.path.insert(0, str(upstream_root.parent))

    from instruction_following_eval.evaluation_lib import (  # pylint: disable=import-error,import-outside-toplevel
        InputExample,
        test_instruction_following_strict,
    )

    task = payload["task"]
    response = payload["response"]
    example = InputExample(
        key=int(task["upstreamId"]),
        instruction_id_list=task["validator"]["instructionIds"],
        prompt=task["prompt"],
        kwargs=task["validator"]["kwargs"],
    )
    result = test_instruction_following_strict(example, {task["prompt"]: response})
    json.dump(
        {
            "valid": result.follow_all_instructions,
            "instructionResults": result.follow_instruction_list,
            "instructionIds": result.instruction_id_list,
        },
        sys.stdout,
    )


if __name__ == "__main__":
    main()
