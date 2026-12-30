import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Alert, Pressable, Share, Text, View } from "react-native";

import { downloadBytes } from "../../api/admin";
import type { AdminTable } from "../../api/types";
import { tr } from "../../i18n";
import { fonts, makeStyles, useTheme } from "../../theme";

/**
 * Excel / PDF / share for admin lists and reports. Excel is made by the server (real data, admins only); PDF is made on
 * the phone from the same table (Android's print engine, so Tamil names print correctly). Both open the share sheet.
 */

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

/** "Online workers" → "MaasilV_Online_workers_2026-12-30_1715". */
export const fileBase = (title: string) => `MaasilV_${title.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "Report"}_${stamp()}`;

async function shareFile(uri: string, mimeType: string, title: string) {
  if (!(await Sharing.isAvailableAsync())) {
    Alert.alert(tr("Sharing is not available on this phone."));
    return;
  }
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: title });
}

export async function shareXlsx(path: string, params: object | undefined, title: string) {
  const bytes = await downloadBytes(path, params);
  const file = new File(Paths.cache, `${fileBase(title)}.xlsx`);
  if (file.exists) file.delete();
  file.create();
  await file.write(new Uint8Array(bytes));
  await shareFile(file.uri, XLSX, title);
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The table as a printable page: A4, landscape when it is wide. */
export function tableHtml(t: AdminTable) {
  const wide = t.columns.length > 7;
  const note = t.truncated ? `<p class="note">${esc(tr("First"))} ${t.rows.length} ${esc(tr("of"))} ${t.total}</p>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page { size: A4 ${wide ? "landscape" : "portrait"}; margin: 12mm; }
    body { font-family: sans-serif; color: #102A43; }
    h1 { font-size: 18px; margin: 0 0 2px; } .sub { font-size: 11px; color: #5B6B7B; margin: 0 0 10px; }
    table { width: 100%; border-collapse: collapse; font-size: ${wide ? 8.5 : 10}px; }
    th { background: #FFF1E7; text-align: left; padding: 4px; border: 1px solid #E3D6CC; }
    td { padding: 3px 4px; border: 1px solid #E5EAF0; vertical-align: top; word-break: break-word; }
    tr:nth-child(even) td { background: #F8FAFC; } .note { font-size: 10px; color: #A84A0F; }
    .foot { margin-top: 8px; font-size: 9px; color: #8896A5; }
  </style></head><body>
    <h1>MaasilV · ${esc(t.title)}</h1><p class="sub">${esc(t.subtitle ?? "")}</p>${note}
    <table><thead><tr>${t.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
    <tbody>${t.rows.map((r) => `<tr>${t.columns.map((_, i) => `<td>${esc(r[i])}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <p class="foot">${esc(tr("Made"))} ${esc(new Date().toLocaleString("en-IN"))}</p>
  </body></html>`;
}

export async function sharePdf(t: AdminTable) {
  const wide = t.columns.length > 7;
  const { uri } = await Print.printToFileAsync({ html: tableHtml(t), width: wide ? 842 : 595, height: wide ? 595 : 842 });
  // A readable name instead of the print engine's random one.
  const named = new File(Paths.cache, `${fileBase(t.title)}.pdf`);
  if (named.exists) named.delete();
  new File(uri).copy(named);
  await shareFile(named.uri, "application/pdf", t.title);
}

/** Plain text for WhatsApp etc.: title and the first rows. */
export async function shareText(t: AdminTable) {
  const lines = t.rows.slice(0, 40).map((r) => r.filter((x) => x !== null && x !== "").join(" · "));
  const more = t.rows.length > 40 ? `\n… +${t.rows.length - 40}` : "";
  await Share.share({ message: `MaasilV · ${t.title}${t.subtitle ? `\n${t.subtitle}` : ""}\n\n${lines.join("\n")}${more}` });
}

/** ⬇ Excel · ⬇ PDF · ↗ Share – one row of buttons. `xlsxPath` is the server's Excel address for the same table. */
export function ExportBar({ table, xlsxPath, xlsxParams }: { table: AdminTable | undefined; xlsxPath: string; xlsxParams?: object }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [busy, setBusy] = useState<"xlsx" | "pdf" | "text" | null>(null);
  const run = async (kind: "xlsx" | "pdf" | "text") => {
    if (!table || busy) return;
    setBusy(kind);
    try {
      if (kind === "xlsx") await shareXlsx(xlsxPath, xlsxParams, table.title);
      else if (kind === "pdf") await sharePdf(table);
      else await shareText(table);
    } catch (e) {
      Alert.alert(tr("Could not make the file"), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const button = (kind: "xlsx" | "pdf" | "text", text: string, bg: string, ink: string) => (
    <Pressable key={kind} accessibilityRole="button" accessibilityState={{ disabled: !table, busy: busy === kind }} disabled={!table || !!busy}
      onPress={() => void run(kind)} style={({ pressed }) => [styles.btn, { backgroundColor: bg }, (pressed || (busy && busy !== kind)) && styles.dim]}>
      <Text style={[styles.text, { color: ink }]} numberOfLines={1}>{busy === kind ? "…" : text}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {button("xlsx", "⬇ Excel", colors.successBg, colors.success)}
      {button("pdf", "⬇ PDF", colors.errorBg, colors.danger)}
      {button("text", `↗ ${tr("Share")}`, colors.surfaceAlt, colors.text)}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.6 },
  text: { fontFamily: fonts.extrabold, fontSize: 13.5 }
}));
