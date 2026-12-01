import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, SectionTitle, Badge } from "../../src/ui";
import { colors, radius, spacing } from "../../src/theme";
import { apiFetch } from "../../src/api";
import { fmtDate, fmtRelative, isValidEmail } from "../../src/utils";
import { formatCredits, useBilling } from "../../src/billing";

type Reminder = {
  id: string;
  title: string;
  message: string;
  scheduled_at: string;
  next_fire_at?: string | null;
  status: string;
  channels: string[];
  repeat_count: number;
  triggered_count: number;
  repeat_interval_hours: number;
  lead_minutes: number;
  target: { is_self: boolean; name?: string; phone?: string; email?: string };
  pending_channels?: string[];
  needs_user_send?: boolean;
};

function fmtInterval(h: number): string {
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (h > 0 && h % 8760 === 0) return plural(h / 8760, "year");
  if (h > 0 && h % 720 === 0) return plural(h / 720, "month");
  if (h > 0 && h % 168 === 0) return plural(h / 168, "week");
  if (h > 0 && h % 24 === 0) return plural(h / 24, "day");
  if (h >= 1) return plural(h, "hour");
  return `${Math.round(h * 60)} min`;
}

const CHANNEL_META: Record<string, { icon: any; label: string }> = {
  push: { icon: "notifications-outline", label: "App Notification" },
  whatsapp: { icon: "logo-whatsapp", label: "WhatsApp" },
  sms: { icon: "chatbubble-outline", label: "SMS" },
  email: { icon: "mail-outline", label: "Email" },
};

export default function ReminderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [r, setR] = useState<Reminder | null>(null);
  const [editing, setEditing] = useState(false);

  const load = async () => {
    try {
      const d = await apiFetch<Reminder>(`/reminders/${id}`);
      setR(d);
    } catch (e: any) {
      if (e?.status === 404) {
        // Deleted, or opened from an old notification: don't sit on "Loading…".
        Alert.alert("Reminder not found", "This reminder was deleted or is no longer available.");
        if (router.canGoBack()) router.back();
        else router.replace("/(app)/dashboard");
        return;
      }
      Alert.alert("Error", e.message);
    }
  };
  useFocusEffect(useCallback(() => { load(); }, [id]));

  const confirm = (title: string, body: string, onOk: () => void, okLabel = "Confirm", destructive = false) => {
    Alert.alert(title, body, [
      { text: "Cancel", style: "cancel" },
      { text: okLabel, style: destructive ? "destructive" : "default", onPress: onOk },
    ]);
  };

  const doAction = async (a: "complete" | "cancel" | "postpone", postpone_minutes = 30) => {
    try {
      await apiFetch(`/reminders/${id}/action`, {
        method: "POST",
        body: JSON.stringify({ action: a, postpone_minutes }),
      });
      if (a === "complete" || a === "cancel") {
        router.back();
      } else {
        await load();
      }
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const action = (a: "complete" | "cancel" | "postpone", postpone_minutes = 30) => {
    if (a === "complete") {
      confirm("Mark as completed?", "This reminder will move to history.", () => doAction(a));
    } else if (a === "cancel") {
      confirm("Cancel this reminder?", "It will stop firing and move to history.", () => doAction(a), "Yes, cancel", true);
    } else {
      confirm(
        "Postpone 30 minutes?",
        "We'll ring you again after 30 minutes.",
        () => doAction(a, postpone_minutes)
      );
    }
  };

  const delReminder = () => {
    confirm(
      "Delete reminder?",
      "This permanently removes the reminder.",
      async () => {
        try {
          await apiFetch(`/reminders/${id}`, { method: "DELETE" });
          router.back();
        } catch (e: any) {
          Alert.alert("Error", e.message);
        }
      },
      "Delete",
      true
    );
  };

  const openChannel = async (channel: string) => {
    if (!r) return;
    const phone = r.target?.phone?.replace(/[^0-9+]/g, "") || "";
    const msg = encodeURIComponent(`${r.title}\n${r.message || ""}`);
    let url = "";
    if (channel === "whatsapp" && phone) {
      url = `https://wa.me/${phone.replace(/^\+/, "")}?text=${msg}`;
    } else if (channel === "sms" && phone) {
      url = Platform.OS === "ios" ? `sms:${phone}&body=${msg}` : `sms:${phone}?body=${msg}`;
    } else if (channel === "email" && r.target?.email) {
      url = `mailto:${r.target.email}?subject=${encodeURIComponent(r.title)}&body=${msg}`;
    }
    if (!url) return Alert.alert("Unavailable", "Contact info missing for this channel.");
    try {
      await Linking.openURL(url);
      // If this channel is pending (reminder has fired for other person), mark it sent
      if (r.pending_channels?.includes(channel)) {
        try {
          await apiFetch(`/reminders/${id}/mark-sent`, {
            method: "POST",
            body: JSON.stringify({ channel }),
          });
          await load();
        } catch {}
      }
    } catch {
      Alert.alert("Can't open", "This device cannot open the selected app.");
    }
  };

  if (!r) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: colors.textMuted }}>Loading…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={["top"]}>
      <View style={styles.topRow}>
        <TouchableOpacity onPress={() => router.back()} testID="detail-back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Reminder</Text>
        <TouchableOpacity onPress={delReminder} testID="detail-delete">
          <Ionicons name="trash-outline" size={22} color={colors.danger} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 80 + Math.max(insets.bottom, 0) }}>
        <View style={styles.hero}>
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
            <Badge
              label={r.status.toUpperCase()}
              color={
                r.status === "completed" ? colors.success : r.status === "cancelled" ? colors.danger : colors.primary
              }
            />
            {!r.target?.is_self && (
              <View style={{ marginLeft: 8 }}>
                <Badge label={`For ${r.target?.name || "contact"}`} color={colors.info} />
              </View>
            )}
          </View>
          <Text style={styles.title}>{r.title}</Text>
          {r.message ? <Text style={styles.msg}>{r.message}</Text> : null}
        </View>

        <Card style={{ marginTop: spacing.md }}>
          <Row icon="calendar-outline" label="Scheduled" value={fmtDate(r.scheduled_at)} />
          {r.next_fire_at && (
            <>
              <Divider />
              <Row icon="flash-outline" label="Next fire" value={`${fmtDate(r.next_fire_at)} · ${fmtRelative(r.next_fire_at)}`} />
            </>
          )}
          <Divider />
          <Row
            icon="repeat-outline"
            label="Repeats"
            value={
              r.repeat_count === 1
                ? "One-time"
                : `${r.triggered_count}/${r.repeat_count === -1 ? "∞" : r.repeat_count} times · every ${fmtInterval(r.repeat_interval_hours)}`
            }
          />
          {r.lead_minutes > 0 && (
            <>
              <Divider />
              <Row icon="alarm-outline" label="Lead" value={`${r.lead_minutes} min before`} />
            </>
          )}
        </Card>

        <View style={{ marginTop: spacing.lg }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <SectionTitle>Delivery channels</SectionTitle>
            {(r.status === "pending" || r.status === "active") && (
              <TouchableOpacity onPress={() => setEditing(true)} hitSlop={8} style={styles.editBtn} testID="edit-channels">
                <Ionicons name="create-outline" size={15} color={colors.primary} />
                <Text style={styles.editText}>Edit</Text>
              </TouchableOpacity>
            )}
          </View>
          {r.pending_channels && r.pending_channels.length > 0 && (
            <Card
              style={{
                backgroundColor: "#FFF4E5",
                borderColor: colors.warning,
                flexDirection: "row",
                alignItems: "center",
                marginBottom: 10,
              }}
              testID="needs-send-banner"
            >
              <Ionicons name="alert-circle" size={22} color={colors.warning} style={{ marginRight: 10 }} />
              <Text style={{ flex: 1, color: colors.text, fontSize: 13 }}>
                It's time! Tap <Text style={{ fontWeight: "700" }}>Send</Text> on each channel below. Reminder moves to history once all are sent.
              </Text>
            </Card>
          )}
          <View style={{ gap: 10 }}>
            {r.channels.map((c) => {
              const isPending = r.pending_channels?.includes(c);
              return (
                <View
                  key={c}
                  style={[
                    styles.channelRow,
                    isPending && { borderColor: colors.warning, backgroundColor: "#FFFBF2" },
                  ]}
                >
                  <View style={styles.chIcon}>
                    <Ionicons name={CHANNEL_META[c]?.icon || "send"} size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: "600" }}>{CHANNEL_META[c]?.label || c}</Text>
                    {isPending && (
                      <Text style={{ color: colors.warning, fontSize: 11, fontWeight: "700", marginTop: 2 }}>
                        TAP SEND TO DELIVER
                      </Text>
                    )}
                  </View>
                  {!r.target?.is_self && c !== "push" && (
                    <TouchableOpacity
                      onPress={() => openChannel(c)}
                      style={[styles.sendBtn, isPending && { backgroundColor: colors.warning }]}
                      testID={`send-${c}`}
                    >
                      <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>Send</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        </View>

        {r.status === "pending" && (
          <View style={{ marginTop: spacing.lg, gap: 10 }}>
            <Button label="Mark as completed" icon="checkmark-done" onPress={() => action("complete")} testID="action-complete" />
            <Button label="Postpone 30 min" variant="secondary" icon="time" onPress={() => action("postpone", 30)} testID="action-postpone" />
            <Button label={r.repeat_count === -1 ? "Stop Reminder" : "Cancel reminder"} variant="danger" icon={r.repeat_count === -1 ? "stop-circle" : "close-circle"} onPress={() => action("cancel")} testID="action-cancel" />
          </View>
        )}
      </ScrollView>
      <EditChannelsSheet
        visible={editing}
        reminder={r}
        onClose={() => setEditing(false)}
        onSaved={(fresh) => { setR(fresh); setEditing(false); }}
      />
    </SafeAreaView>
  );
}

const CHANNEL_ORDER = ["push", "whatsapp", "sms", "email"] as const;

// Turn channels on or off for a reminder that's still running. The backend checks
// the same rules (plan, contact details) and they apply from the next time it fires.
function EditChannelsSheet({
  visible,
  reminder,
  onClose,
  onSaved,
}: {
  visible: boolean;
  reminder: Reminder;
  onClose: () => void;
  onSaved: (r: Reminder) => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { billing } = useBilling();
  const [picked, setPicked] = useState<string[]>(reminder.channels);
  const [phone, setPhone] = useState(reminder.target?.phone || "");
  const [email, setEmail] = useState(reminder.target?.email || "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const isSelf = reminder.target?.is_self !== false;
  const isFree = billing?.plan === "free";
  const rates = billing?.rates;

  // Start from the saved channels each time the sheet opens.
  React.useEffect(() => {
    if (visible) {
      setPicked(reminder.channels);
      setPhone(reminder.target?.phone || "");
      setEmail(reminder.target?.email || "");
      setErr("");
    }
  }, [visible, reminder]);

  // On Free, paid channels can be switched off but not on.
  const locked = (c: string) => isFree && c !== "push" && !reminder.channels.includes(c);
  const toggle = (c: string) => {
    if (locked(c)) return;
    setErr("");
    setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  };
  const needsPhone = !isSelf && (picked.includes("whatsapp") || picked.includes("sms"));
  const needsEmail = !isSelf && picked.includes("email");
  const costOf = (c: string) => {
    if (c === "push") return "Free";
    const v = rates ? (rates as unknown as Record<string, unknown>)[c] : null;
    return typeof v === "number" ? `${formatCredits(v)} credits per message` : "";
  };

  const save = async () => {
    setErr("");
    if (picked.length === 0) return setErr("Keep at least one channel on.");
    const digits = phone.replace(/\D/g, "");
    if (needsPhone && (digits.length < 7 || digits.length > 15)) {
      return setErr("Add their phone number with the country code, like +91 98765 43210.");
    }
    if (needsEmail && !isValidEmail(email)) return setErr("Add a valid email address for them.");
    const body: Record<string, unknown> = { channels: CHANNEL_ORDER.filter((c) => picked.includes(c)) };
    if (needsPhone && phone.trim() !== (reminder.target?.phone || "")) {
      body.target_phone = phone.trim().startsWith("+") ? phone.trim() : `+${digits}`;
    }
    if (needsEmail && email.trim().toLowerCase() !== (reminder.target?.email || "")) {
      body.target_email = email.trim().toLowerCase();
    }
    setSaving(true);
    try {
      const fresh = await apiFetch<Reminder>(`/reminders/${reminder.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      onSaved(fresh);
    } catch (e: any) {
      setErr(e.message || "Couldn't save the channels. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const whose = reminder.target?.name ? `${reminder.target.name}'s` : "Their";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TouchableOpacity style={sheet.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={[sheet.panel, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm }]}>
          <View style={sheet.handle} />
          <Text style={sheet.title}>Delivery channels</Text>
          <Text style={sheet.sub}>Changes apply from the next time this reminder goes off.</Text>

          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
            {CHANNEL_ORDER.map((c) => {
              const on = picked.includes(c);
              const isLocked = locked(c);
              return (
                <TouchableOpacity
                  key={c}
                  activeOpacity={0.8}
                  onPress={() => toggle(c)}
                  style={[sheet.row, on && sheet.rowOn, isLocked && { opacity: 0.55 }]}
                  testID={`edit-ch-${c}`}
                >
                  <View style={styles.chIcon}>
                    <Ionicons name={CHANNEL_META[c].icon} size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: "600" }}>{CHANNEL_META[c].label}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 1 }}>
                      {isLocked ? "Needs a credit pack" : costOf(c)}
                    </Text>
                  </View>
                  <Ionicons
                    name={isLocked ? "lock-closed" : on ? "checkbox" : "square-outline"}
                    size={22}
                    color={on ? colors.primary : colors.textMuted}
                  />
                </TouchableOpacity>
              );
            })}

            {isFree && (
              <TouchableOpacity onPress={() => { onClose(); router.push("/plans"); }} style={{ marginTop: 4, marginBottom: 6 }}>
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>
                  See credit packs to unlock WhatsApp, SMS and email
                </Text>
              </TouchableOpacity>
            )}

            {needsPhone && (
              <View style={{ marginTop: spacing.sm }}>
                <Text style={sheet.label}>{`${whose} phone number`}</Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+91 98765 43210"
                  placeholderTextColor={colors.placeholder}
                  keyboardType="phone-pad"
                  style={sheet.input}
                  testID="edit-ch-phone"
                />
              </View>
            )}
            {needsEmail && (
              <View style={{ marginTop: spacing.sm }}>
                <Text style={sheet.label}>{`${whose} email`}</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="name@example.com"
                  placeholderTextColor={colors.placeholder}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={sheet.input}
                  testID="edit-ch-email"
                />
              </View>
            )}
          </ScrollView>

          {err ? <Text style={sheet.err}>{err}</Text> : null}
          <View style={{ flexDirection: "row", gap: 10, marginTop: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Button label="Cancel" variant="secondary" onPress={onClose} testID="edit-ch-cancel" />
            </View>
            <View style={{ flex: 1 }}>
              {saving ? (
                <View style={sheet.savingBox}><ActivityIndicator color="#fff" /></View>
              ) : (
                <Button label="Save" onPress={save} testID="edit-ch-save" />
              )}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const sheet = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  panel: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: spacing.md },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 4, marginBottom: spacing.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    borderRadius: radius.md,
    marginBottom: 8,
  },
  rowOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  label: { fontSize: 13, fontWeight: "600", color: colors.text, marginBottom: 6 },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    fontSize: 16,
    color: colors.text,
  },
  err: { color: colors.danger, fontSize: 13, marginTop: spacing.sm },
  savingBox: {
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});

function Row({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={rowStyles.row}>
      <View style={rowStyles.iconWrap}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{label}</Text>
        <Text style={{ color: colors.text, fontWeight: "600" }}>{value}</Text>
      </View>
    </View>
  );
}
function Divider() { return <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 6 }} />; }

const rowStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  iconWrap: {
    width: 34, height: 34, borderRadius: 10, backgroundColor: colors.primaryTint,
    alignItems: "center", justifyContent: "center", marginRight: 12,
  },
});

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  topTitle: { fontSize: 18, fontWeight: "700", color: colors.text },
  hero: {
    backgroundColor: colors.primaryTint,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  title: { fontSize: 26, fontWeight: "800", color: colors.text, letterSpacing: -0.5 },
  msg: { color: colors.text, marginTop: 6, fontSize: 15, opacity: 0.85 },
  channelRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    borderRadius: radius.md,
  },
  chIcon: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primaryTint,
    alignItems: "center", justifyContent: "center", marginRight: 10,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryTint,
    marginBottom: 10,
  },
  editText: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  sendBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
});
