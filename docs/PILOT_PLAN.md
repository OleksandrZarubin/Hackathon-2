# SEAC — Pilot Deployment Plan

> This plan describes how SEAC would be deployed in a real Ukrainian community after the hackathon prototype phase.

## Scope

One district in a medium-sized Ukrainian city.  
Pilot cohort: 5–10 community objects (schools, shelters, medical points, administrative buildings).

## Phase 0 — Preparation (Month 1)

- Survey each object: existing meters, sensors, communication channels.
- Identify available data sources: smart meters, generator controllers, manual logs.
- Agree on data formats and update frequency with facility managers.
- Train dispatchers on UI.

## Phase 1 — Passive Monitoring (Months 2–3)

- Deploy SEAC locally on a single-board computer or a municipality server.
- Connect read-only data feeds (CSV uploads, API pulls, manual entry forms).
- Validate simulation accuracy against historical outage records.
- Tune model parameters per object (battery SoH, generator consumption, etc.).

## Phase 2 — Active Monitoring (Months 4–6)

- Enable real-time polling (REST API or database sync) from facility controllers.
- Activate anomaly detection (rule-based first, then enable Isolation Forest after 30 days of baseline).
- Dispatchers monitor the dashboard; acknowledge alerts; record decisions in the journal.
- Weekly review: compare predicted autonomy vs actual.

## Phase 3 — Plan Coordination (Months 7–12)

- Enable the Resource Optimization Engine for real objects.
- Dispatchers use "extended outage" scenario to rehearse response plans.
- Record and review operator decisions.
- Measure: false positive rate, response time improvement, unplanned downtime reduction.

## Data Privacy

- No personal data is collected. Object sensors report aggregated physical quantities only.
- SEAC is deployed on-premises or on municipality-owned infrastructure.
- No data leaves the local network without explicit export.

## Success Metrics

| Metric | Target |
|---|---|
| Dispatcher alert response time | -30% vs baseline |
| Unplanned generator startup | Reduce preventable failures by 50% |
| Resident information availability | 24/7 public board uptime |
| Object autonomy forecast accuracy | ±10% vs actual for 8-hour window |

## Limitations and Risks

| Risk | Mitigation |
|---|---|
| Sensor data gaps | Manual entry fallback; flag missing data in UI |
| Model accuracy degradation | Quarterly retraining; model version log |
| Staff turnover | Training documentation; in-app help texts |
| Power outage of SEAC server | UPS on server; local PWA cache for 30 min offline read |
