"""Digital Twin physics modules (Phase B2).

Each module is a pure function (or a small set of them) that takes an
explicit, already-typed state plus the parameters it needs, and returns
the next state. None of them touch I/O, the registry, or the event
journal — that orchestration lives in `digital_twin.py`.
"""
