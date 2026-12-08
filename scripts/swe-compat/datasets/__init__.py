"""Compatibility shim for local-JSON-only SWE-bench harness runs."""


class Dataset(list):
    pass


def _unsupported(*_args, **_kwargs):
    raise RuntimeError("RouterBench pins SWE-bench input to local JSONL; remote datasets loading is disabled")


load_dataset = _unsupported
load_from_disk = _unsupported
