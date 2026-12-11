"""Infrastructure Dependency Engine — supported subset, documented.

Of the three `DependencyKind` values:

- `requires`: evaluated here. If the dependency declares
  `min_source_level` (a fraction of the source *resource's* capacity),
  the source's current level (from `resource_levels`) is compared against
  it (e.g. the generator requiring fuel above a reserve fraction).
  Otherwise `source` is the shared electrical bus rather than a specific
  breaker (e.g. the demo fixture's "pump requires grid-ac"), so there is
  no separate per-target power line to check — in that case this function
  uses the *target's* own already-decided powered/served state (from
  `powered_map`, built by the consumer priority allocation in
  digital_twin.py) as the practical availability signal. Either way, a
  failing dependency's own `id` is returned so the caller (digital_twin.py)
  can edge-trigger its `effect` code as a journal event exactly once per
  occurrence, instead of once per step.
- `supplies`: NOT re-implemented here. It is already realized by the
  Electricity Balance Engine's merit-order dispatch (solar supplies the
  battery, battery/generator supply the bus) — duplicating it here would
  risk the two disagreeing.
- `degrades`: accepted by the schema but not evaluated in Phase B2
  (documented limitation; a candidate for Phase B4).

This function does one pass, not a fixed-point cascade: a target that
fails here is not re-checked as a source for a second dependency in the
same call. For the demo fixture's two-hop depth (grid -> pump,
fuel -> generator) that is sufficient; deeper chains are a known
limitation.
"""
from __future__ import annotations

from ..models.object_config import DependencyKind, ObjectConfig


def evaluate_requires(
    cfg: ObjectConfig,
    *,
    powered_map: dict[str, bool],
    resource_levels: dict[str, float],
    resource_capacity: dict[str, float],
) -> set[str]:
    """Returns the set of `requires` dependency ids that are currently failing."""
    failed_ids: set[str] = set()

    for dep in cfg.dependencies:
        if dep.kind != DependencyKind.requires:
            continue

        if dep.min_source_level is not None and dep.source in resource_levels:
            capacity = resource_capacity.get(dep.source)
            level = resource_levels[dep.source]
            fraction = (level / capacity) if capacity else 1.0
            ok = fraction >= dep.min_source_level
        else:
            ok = powered_map.get(dep.target, True)

        if not ok:
            failed_ids.add(dep.id)

    return failed_ids
