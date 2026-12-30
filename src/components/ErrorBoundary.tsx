import { Component, type ErrorInfo, type ReactNode } from "react";
import { Text, View } from "react-native";

import { fonts, makeStyles, useTheme } from "../theme";
import { reportError } from "../utils/errorReporting";
import { Icon } from "./brand";
import { Button } from "./ui";
import { tr } from "../i18n";

/**
 * A screen that throws while drawing shows this instead of a white screen; the error goes to the admin Error log.
 * "Try again" draws the app again from the start of the current screen.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, { componentStack: info.componentStack ?? undefined });
  }

  render() {
    return this.state.failed ? <Fallback onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}

function Fallback({ onRetry }: { onRetry: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={styles.icon}><Icon name="alert" size={30} color={colors.danger} /></View>
      <Text style={styles.title} accessibilityRole="header">{tr("Something went wrong")}</Text>
      <Text style={styles.text}>{tr("This screen stopped working. The problem has been reported to MaasilV. Please try again.")}</Text>
      <Button title={tr("Try again")} onPress={onRetry} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 28, backgroundColor: c.background },
  icon: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt },
  title: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text, textAlign: "center" },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.muted, textAlign: "center", marginBottom: 6 }
}));
