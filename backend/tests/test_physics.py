"""Unit tests for the Phase B2 physics modules — pure functions, no API/registry."""
from __future__ import annotations

from app.modules.battery import apply_power
from app.modules.electricity import electricity_step
from app.modules.generator import generator_step
from app.modules.state import BatteryState, GeneratorState, ThermalState, WaterState
from app.modules.thermal import thermal_step
from app.modules.units import dt_hours, l_per_day_to_l_per_step
from app.modules.water import water_step

# ---------------------------------------------------------------------------
# Electricity Balance Engine
# ---------------------------------------------------------------------------

def test_electricity_balance_conserves_energy_no_deficit():
    battery = BatteryState(energy_kwh=50.0, capacity_kwh=100.0, soh_percent=100.0)
    bus, _ = electricity_step(
        requested_load_kw=10.0,
        solar_available_kw=4.0,
        battery=battery,
        battery_max_discharge_kw=25.0,
        battery_max_charge_kw=20.0,
        battery_charge_efficiency=0.96,
        battery_discharge_efficiency=0.97,
        battery_reserve_kwh=20.0,
        generator_running=False,
        generator_rated_kw=40.0,
        external_grid_available=True,
        external_grid_capacity_kw=50.0,
        dt_hours=1.0,
    )
    # served must equal the sum of what was actually drawn from each source
    assert bus.served_load_kw == bus.solar_power_kw + bus.grid_power_kw + max(0.0, bus.battery_power_kw)
    assert bus.unserved_load_kw == 0.0
    assert bus.served_load_kw == 10.0


def test_electricity_balance_deficit_is_honest_not_fabricated():
    bus, _ = electricity_step(
        requested_load_kw=100.0,
        solar_available_kw=0.0,
        battery=None,
        battery_max_discharge_kw=0.0,
        battery_max_charge_kw=0.0,
        battery_charge_efficiency=1.0,
        battery_discharge_efficiency=1.0,
        battery_reserve_kwh=0.0,
        generator_running=False,
        generator_rated_kw=0.0,
        external_grid_available=False,
        external_grid_capacity_kw=0.0,
        dt_hours=1.0,
    )
    assert bus.served_load_kw == 0.0
    assert bus.unserved_load_kw == 100.0  # no energy invented from nothing


def test_battery_discharge_respects_reserve_level_s5():
    """S-5: the dispatcher must never offer discharge power below reserve_level."""
    battery = BatteryState(energy_kwh=21.0, capacity_kwh=100.0, soh_percent=100.0)
    bus, _ = electricity_step(
        requested_load_kw=50.0,
        solar_available_kw=0.0,
        battery=battery,
        battery_max_discharge_kw=25.0,
        battery_max_charge_kw=20.0,
        battery_charge_efficiency=0.96,
        battery_discharge_efficiency=0.97,
        battery_reserve_kwh=20.0,  # only 1 kWh of battery is actually usable
        generator_running=False,
        generator_rated_kw=0.0,
        external_grid_available=False,
        external_grid_capacity_kw=0.0,
        dt_hours=1.0,
    )
    # at most ~1kWh * discharge_eff can be drawn in 1 hour from this battery
    assert bus.battery_power_kw <= 1.0 / 0.97 + 1e-9
    assert bus.unserved_load_kw > 0


def test_battery_never_charges_and_discharges_same_step():
    battery = BatteryState(energy_kwh=50.0, capacity_kwh=100.0, soh_percent=100.0)
    bus, signed = electricity_step(
        requested_load_kw=5.0,
        solar_available_kw=20.0,  # big surplus after demand
        battery=battery,
        battery_max_discharge_kw=25.0,
        battery_max_charge_kw=20.0,
        battery_charge_efficiency=0.96,
        battery_discharge_efficiency=0.97,
        battery_reserve_kwh=20.0,
        generator_running=False,
        generator_rated_kw=0.0,
        external_grid_available=True,
        external_grid_capacity_kw=50.0,
        dt_hours=1.0,
    )
    assert signed < 0  # charging (surplus solar), never both
    assert bus.unserved_load_kw == 0.0


# ---------------------------------------------------------------------------
# Battery Model
# ---------------------------------------------------------------------------

def test_battery_charge_increases_soc():
    battery = BatteryState(energy_kwh=50.0, capacity_kwh=100.0, soh_percent=100.0)
    new = apply_power(
        battery, charge_power_kw=10.0, dt_hours=1.0, charge_efficiency=0.96,
        discharge_efficiency=0.97, chemistry="LFP", ambient_temp_c=20.0,
    )
    assert new.energy_kwh > battery.energy_kwh
    assert new.energy_kwh == 50.0 + 10.0 * 0.96


def test_battery_discharge_decreases_soc():
    battery = BatteryState(energy_kwh=50.0, capacity_kwh=100.0, soh_percent=100.0)
    new = apply_power(
        battery, charge_power_kw=-10.0, dt_hours=1.0, charge_efficiency=0.96,
        discharge_efficiency=0.97, chemistry="LFP", ambient_temp_c=20.0,
    )
    assert new.energy_kwh == 50.0 - 10.0 / 0.97
    assert new.energy_kwh < battery.energy_kwh


def test_battery_capacity_limit_clamps_at_full():
    battery = BatteryState(energy_kwh=99.0, capacity_kwh=100.0, soh_percent=100.0)
    new = apply_power(
        battery, charge_power_kw=50.0, dt_hours=1.0, charge_efficiency=1.0,
        discharge_efficiency=1.0, chemistry="LFP", ambient_temp_c=20.0,
    )
    assert new.energy_kwh == 100.0  # never exceeds effective capacity


def test_battery_discharge_limit_clamps_at_zero():
    battery = BatteryState(energy_kwh=1.0, capacity_kwh=100.0, soh_percent=100.0)
    new = apply_power(
        battery, charge_power_kw=-50.0, dt_hours=1.0, charge_efficiency=1.0,
        discharge_efficiency=1.0, chemistry="LFP", ambient_temp_c=20.0,
    )
    assert new.energy_kwh == 0.0  # never goes negative


def test_battery_soh_degrades_with_throughput():
    battery = BatteryState(energy_kwh=50.0, capacity_kwh=100.0, soh_percent=100.0)
    new = apply_power(
        battery, charge_power_kw=-50.0, dt_hours=1.0, charge_efficiency=1.0,
        discharge_efficiency=1.0, chemistry="LFP", ambient_temp_c=20.0,
    )
    assert new.soh_percent < 100.0
    assert new.lifetime_throughput_kwh == 50.0


# ---------------------------------------------------------------------------
# Water Resource Model
# ---------------------------------------------------------------------------

def test_l_per_day_to_l_per_step_conversion():
    assert l_per_day_to_l_per_step(500.0, step_seconds=60.0) == 500.0 * 60.0 / 86400.0


def test_water_consumption_reduces_volume():
    water = WaterState(volume_l=1000.0, capacity_l=5000.0, reserve_l=200.0)
    new = water_step(
        water, consumption_l_per_step=50.0, pump_powered=False,
        pump_flow_l_per_min=None, step_seconds=60.0, external_supply_available=True,
    )
    assert new.volume_l == 950.0


def test_pump_without_power_stops_delivery():
    water = WaterState(volume_l=1000.0, capacity_l=5000.0, reserve_l=200.0)
    new = water_step(
        water, consumption_l_per_step=10.0, pump_powered=False,
        pump_flow_l_per_min=25.0, step_seconds=60.0, external_supply_available=True,
    )
    assert new.pump_running is False
    assert new.estimated_pressure_kpa == 0.0


def test_pump_runs_when_powered_regardless_of_source():
    """The water model only cares whether the pump IS powered, not by what —
    a battery/generator-backed bus during a grid outage powers it the same way."""
    water = WaterState(volume_l=1000.0, capacity_l=5000.0, reserve_l=200.0)
    new = water_step(
        water, consumption_l_per_step=10.0, pump_powered=True,
        pump_flow_l_per_min=25.0, step_seconds=60.0, external_supply_available=True,
    )
    assert new.pump_running is True
    assert new.delivered is True
    assert new.volume_l > water.volume_l  # pump inflow (25 L/min) exceeds consumption


def test_water_never_goes_negative():
    water = WaterState(volume_l=5.0, capacity_l=5000.0, reserve_l=200.0)
    new = water_step(
        water, consumption_l_per_step=500.0, pump_powered=False,
        pump_flow_l_per_min=None, step_seconds=60.0, external_supply_available=False,
    )
    assert new.volume_l == 0.0


# ---------------------------------------------------------------------------
# Thermal Model
# ---------------------------------------------------------------------------

def test_building_cools_gradually_not_instantly_when_heating_off():
    thermal = ThermalState(indoor_temp_c=20.0, outdoor_temp_c=-5.0)
    new = thermal_step(
        thermal, heating_power_kw=0.0, heating_efficiency=1.0, heating_available=False,
        outdoor_temp_c=-5.0, dt_hours=1.0,
    )
    assert new.indoor_temp_c < 20.0
    assert new.indoor_temp_c > -5.0  # must not snap to outdoor temperature


def test_heating_raises_indoor_temperature():
    thermal = ThermalState(indoor_temp_c=15.0, outdoor_temp_c=-5.0)
    new = thermal_step(
        thermal, heating_power_kw=60.0, heating_efficiency=0.9, heating_available=True,
        outdoor_temp_c=-5.0, dt_hours=1.0,
    )
    assert new.indoor_temp_c > 15.0


# ---------------------------------------------------------------------------
# Generator & Fuel Model
# ---------------------------------------------------------------------------

def test_fuel_consumption_formula():
    gen = GeneratorState(running=True, fuel_l=100.0, fuel_capacity_l=500.0, fuel_reserve_l=10.0)
    new = generator_step(
        gen, output_kw=10.0, rated_power_kw=40.0, fuel_consumption_l_per_kwh=0.28,
        startup_seconds=30.0, fuel_reserve_l=10.0, start_command=True,
        dt_hours=1.0, dt_seconds=3600.0,
    )
    assert new.fuel_l == 100.0 - 10.0 * 1.0 * 0.28


def test_generator_stalls_when_fuel_reaches_reserve():
    gen = GeneratorState(running=True, fuel_l=10.5, fuel_capacity_l=500.0, fuel_reserve_l=10.0)
    new = generator_step(
        gen, output_kw=40.0, rated_power_kw=40.0, fuel_consumption_l_per_kwh=0.28,
        startup_seconds=30.0, fuel_reserve_l=10.0, start_command=True,
        dt_hours=1.0, dt_seconds=3600.0,
    )
    assert new.running is False
    assert new.stalled is True
    assert new.fuel_l >= 10.0 - 1e-9  # never dips below the reserve bound (S-5)


def test_generator_never_goes_negative_fuel():
    gen = GeneratorState(running=True, fuel_l=1.0, fuel_capacity_l=500.0, fuel_reserve_l=0.0)
    new = generator_step(
        gen, output_kw=40.0, rated_power_kw=40.0, fuel_consumption_l_per_kwh=0.28,
        startup_seconds=30.0, fuel_reserve_l=0.0, start_command=True,
        dt_hours=1.0, dt_seconds=3600.0,
    )
    assert new.fuel_l >= 0.0


def test_generator_startup_delay_before_running():
    gen = GeneratorState(running=False, fuel_l=100.0, fuel_capacity_l=500.0, fuel_reserve_l=10.0)
    new = generator_step(
        gen, output_kw=0.0, rated_power_kw=40.0, fuel_consumption_l_per_kwh=0.28,
        startup_seconds=30.0, fuel_reserve_l=10.0, start_command=True,
        dt_hours=1.0, dt_seconds=10.0,  # 10s of a 30s startup
    )
    assert new.running is False
    assert new.starting is True
    assert new.start_remaining_s == 20.0


def test_dt_hours_conversion():
    assert dt_hours(3600) == 1.0
    assert dt_hours(60) == 1.0 / 60.0
