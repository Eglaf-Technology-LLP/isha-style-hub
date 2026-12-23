import { Printer } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { sharePdf } from '@/lib/pdf';
import { pdfHtml } from '@/lib/taxDocsHtml';
import { colors } from '@/theme';
import { Button, Sans } from './ui';

// "Print / Save as PDF" under a tax invoice, credit note or refund receipt
// (the website's button of the same name). `docs` builds each document's
// page (src/lib/taxDocsHtml.ts) when the button is pressed.
export function PdfButton({
  title,
  docs,
}: {
  title: string;
  docs: () => string[];
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(
    null,
  );
  const press = async () => {
    setBusy(true);
    setNote(null);
    try {
      const done = await sharePdf(pdfHtml(title, docs()), title);
      if (done.kind === 'saved')
        setNote({
          text: `Saved to ${done.where}. Open it from the Files app to print it.`,
        });
    } catch {
      setNote({ text: 'Could not make the PDF. Please try again.', bad: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.wrap}>
      <Button
        label={busy ? 'Making PDF…' : 'Print / Save as PDF'}
        variant="outline"
        disabled={busy}
        onPress={press}
        icon={
          busy ? (
            <ActivityIndicator size="small" color={colors.mutedForeground} />
          ) : (
            <Printer size={16} color={colors.foreground} />
          )
        }
      />
      {note ? (
        <Sans style={[styles.note, note.bad && styles.bad]}>{note.text}</Sans>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16 },
  note: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: 8,
  },
  bad: { color: colors.destructive },
});
