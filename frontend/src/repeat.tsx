import React, { useState } from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "./theme";

// Repeat settings shared by the new-reminder wizard and the "edit schedule" sheet,
// so both apply the same limits (the backend caps the interval at 43800 hours).

export type RepeatUnit = "min" | "hour" | "day" | "week" | "month" | "year";

export const UNIT_HOURS: Record<RepeatUnit, number> = {
  min: 1 / 60,
  hour: 1,
  day: 24,
  week: 168,
  month: 720,
  year: 8760,
};

export const UNIT_OPTIONS: { value: RepeatUnit; label: string }[] = [
  { value: "min", label: "Minutes" },
  { value: "hour", label: "Hours" },
  { value: "day", label: "Days" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
  { value: "year", label: "Yearly" },
];

// Per-unit interval limits (all equal ≤ 5 years; backend caps at 43800 hours)
export const UNIT_MAX: Record<RepeatUnit, { max: number; label: string }> = {
  min: { max: 10080, label: "minutes (1 week)" },
  hour: { max: 8760, label: "hours (1 year)" },
  day: { max: 365, label: "days (1 year)" },
  week: { max: 52, label: "weeks (1 year)" },
  month: { max: 24, label: "months (2 years)" },
  year: { max: 5, label: "years" },
};

export const MAX_REPEAT_COUNT = 50;

export const digitsOnly = (t: string) => t.replace(/[^0-9]/g, "");

/** A saved interval in hours, as the number + unit the form shows. */
export function splitInterval(hours: number): { value: string; unit: RepeatUnit } {
  if (hours < 1) return { value: String(Math.round(hours * 60)), unit: "min" };
  if (hours % 8760 === 0) return { value: String(hours / 8760), unit: "year" };
  if (hours % 720 === 0) return { value: String(hours / 720), unit: "month" };
  if (hours % 168 === 0) return { value: String(hours / 168), unit: "week" };
  if (hours % 24 === 0) return { value: String(hours / 24), unit: "day" };
  return { value: String(hours), unit: "hour" };
}

export const intervalHours = (value: string, unit: RepeatUnit) => (parseFloat(value) || 0) * UNIT_HOURS[unit];

/** Form value → API repeat_count: off or blank = once (1), "0" = unlimited (-1). */
export function repeatCountFromText(enabled: boolean, text: string): number {
  const t = text.trim();
  if (!enabled || t === "") return 1;
  const n = parseInt(t);
  return n === 0 ? -1 : n || 1;
}

/** The checks for an enabled repeat; null when the values are fine. */
export function repeatError(
  countText: string,
  valueText: string,
  unit: RepeatUnit,
  maxCount = MAX_REPEAT_COUNT
): string | null {
  const rc = countText.trim();
  if (rc === "") return "Enter how many times to repeat (0 for unlimited).";
  const n = parseInt(rc);
  if (isNaN(n) || n < 0) return "Repeat count must be 0 or a positive number.";
  if (n > maxCount) return `Repeat count can't exceed ${maxCount}.`;
  const iv = valueText.trim();
  if (iv === "") return "Enter the repeat interval.";
  const v = parseInt(iv);
  if (isNaN(v) || v < 1) return "Repeat interval must be at least 1.";
  const { max, label } = UNIT_MAX[unit];
  if (v > max) return `Repeat interval can't exceed ${max} ${label}.`;
  return null;
}

export function UnitDropdown({ value, onChange }: { value: RepeatUnit; onChange: (u: RepeatUnit) => void }) {
  const [open, setOpen] = useState(false);
  const current = UNIT_OPTIONS.find((o) => o.value === value)!;
  return (
    <>
      <TouchableOpacity style={ddStyles.trigger} activeOpacity={0.85} onPress={() => setOpen(true)} testID="wizard-repeat-unit">
        <Text style={ddStyles.triggerText}>{current.label}</Text>
        <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
      </TouchableOpacity>
      <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={ddStyles.overlay} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={ddStyles.menu}>
            {UNIT_OPTIONS.map((o) => {
              const selected = o.value === value;
              return (
                <TouchableOpacity
                  key={o.value}
                  style={[ddStyles.item, selected && { backgroundColor: colors.primaryTint }]}
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  testID={`repeat-unit-${o.value}`}
                >
                  <Text style={{ color: selected ? colors.primary : colors.text, fontSize: 15, fontWeight: selected ? "700" : "500" }}>
                    {o.label}
                  </Text>
                  {selected && <Ionicons name="checkmark" size={16} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const ddStyles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  triggerText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", padding: spacing.lg },
  menu: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: 6,
    width: "100%",
    maxWidth: 380,
    alignSelf: "center",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
  },
});
