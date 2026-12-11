"""Bilingual Event Journal messages for Digital Twin event codes.

Every code the physics modules can emit (app/modules/digital_twin.py, plus
whatever `effect` codes an object's own dependencies declare) should have
an entry here. A code without one still gets a generic bilingual message
instead of crashing a simulation step — i18n ("both languages mandatory")
is enforced by LocalizedText regardless of whether this table is complete.
"""
from __future__ import annotations

from .models.common import LocalizedText

_MESSAGES: dict[str, tuple[str, str]] = {
    "grid.outage.started": ("External grid outage started.", "Почалося відключення зовнішньої мережі."),
    "grid.outage.ended": ("External grid outage ended.", "Відключення зовнішньої мережі закінчилося."),
    "grid.voltage_sag.started": ("Grid voltage sag started.", "Почався провал напруги мережі."),
    "grid.voltage_sag.ended": ("Grid voltage sag ended.", "Провал напруги мережі закінчився."),
    "water.supply_loss.started": ("External water supply lost.", "Втрачено зовнішнє водопостачання."),
    "water.supply_loss.ended": ("External water supply restored.", "Зовнішнє водопостачання відновлено."),
    "generator.failure.started": ("Generator failure started.", "Почалася несправність генератора."),
    "generator.failure.ended": ("Generator failure ended.", "Несправність генератора усунена."),
    "fault.unimplemented_type": (
        "Scenario fault type has no physical model yet; no effect was applied.",
        "Для цього типу аварії ще немає фізичної моделі; ефект не застосовано.",
    ),
    "battery.low_reserve": (
        "Battery energy is at or below its configured reserve level.",
        "Заряд акумулятора на рівні резерву або нижче.",
    ),
    "battery.depleted": ("Battery is fully depleted.", "Акумулятор повністю розряджений."),
    "water.low_reserve": (
        "Water tank level is at or below its configured reserve level.",
        "Рівень води в баку на рівні резерву або нижче.",
    ),
    "water.pump_offline": ("Water pump is offline; delivery has stopped.", "Насос вимкнений; подача води зупинена."),
    "infrastructure.elevator_offline": ("Elevator is offline (no power).", "Ліфт вимкнений (немає живлення)."),
    "fuel.critically_low": (
        "Fuel tank is critically low relative to the generator's reserve fraction.",
        "Рівень паливного бака критично низький відносно резерву генератора.",
    ),
    "generator.stalled": (
        "Generator stopped: fuel reached its reserve level.",
        "Генератор зупинився: паливо досягло рівня резерву.",
    ),
    "power.critical_consumer_unserved": (
        "Available power cannot cover a critical consumer's demand.",
        "Наявної потужності не вистачає для критичного споживача.",
    ),
    "plan.confirmed": (
        "Operator confirmed a resource-saving plan. Journaling only — no physical state changed (S-4).",
        "Оператор підтвердив план збереження ресурсів. Лише запис у журнал — фізичний стан не змінено (S-4).",
    ),
}


def event_message(code: str) -> LocalizedText:
    en, uk = _MESSAGES.get(code, (f"Event: {code}", f"Подія: {code}"))
    return LocalizedText(en=en, uk=uk)
