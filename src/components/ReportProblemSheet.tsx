import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ImagePlus,
  Video,
  X,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatDateTimeInWords } from '@/lib/dates';
import type { OrderItem } from '@/lib/orders';
import {
  PROBLEM_EVIDENCE_FOLDER,
  PROBLEM_MAX_PHOTOS,
  PROBLEM_MIN_PHOTOS,
  PROBLEM_NOTE_MAX,
  PROBLEM_NOTE_MIN,
  PROBLEM_REASONS,
  PROBLEM_REPORT_WINDOW_HOURS,
  ProblemReason,
  reportProblem,
} from '@/lib/problemReport';
import {
  PHOTO_FORMATS,
  photoProblem,
  pickPhotos,
  pickVideo,
  uploadPhoto,
  uploadVideo,
  VIDEO_FORMATS,
  videoProblem,
} from '@/lib/returns';
import { toast } from '@/lib/toast';
import { colors, fonts } from '@/theme';
import { Sheet } from './Listing';
import { Button, Sans, Serif, Touch } from './ui';

// Report a problem (src/lib/problemReport.ts) - the website's
// ReportProblemDialog: within 24 hours of delivery, with the unboxing video
// and photos. Sent to report-order-problem, which gives it a ticket number
// and tells the admins and the boutique.
export function ReportProblemSheet({
  orderId,
  items,
  closesAt,
  visible,
  onClose,
}: {
  orderId: string;
  // Only pieces whose part was delivered less than 24 hours ago.
  items: OrderItem[];
  closesAt: number | null;
  visible: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState<ProblemReason | null>(null);
  const [note, setNote] = useState('');
  const [video, setVideo] = useState<{ url: string; label: string } | null>(
    null,
  );
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState<'video' | 'photos' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    ticket: string;
    ackSent: boolean;
  } | null>(null);

  // A fresh form each time it opens; one piece is picked for you.
  useEffect(() => {
    if (!visible) return;
    setPicked(items.length === 1 ? { [items[0].id]: true } : {});
    setReason(null);
    setNote('');
    setVideo(null);
    setPhotos([]);
    setError(null);
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const chosen = items.filter(i => picked[i.id]);
  const noteLength = note.trim().length;
  const problems = [
    chosen.length === 0 && 'Choose the piece(s) the problem is with.',
    !reason && 'Choose what the problem is.',
    !video && 'Add your unboxing video.',
    photos.length < PROBLEM_MIN_PHOTOS &&
      'Add at least one photo of the problem.',
    noteLength < PROBLEM_NOTE_MIN &&
      `Tell us a little more in the note (at least ${PROBLEM_NOTE_MIN} characters).`,
  ].filter((p): p is string => !!p);

  const addVideo = async (camera: boolean) => {
    const asset = await pickVideo(camera);
    if (!asset) return;
    const refused = videoProblem(asset);
    if (refused) return toast(refused, { important: true });
    setUploading('video');
    const url = await uploadVideo(asset, PROBLEM_EVIDENCE_FOLDER);
    setUploading(null);
    if (!url)
      return toast('Video upload failed - please try again', {
        important: true,
      });
    const mb = (asset.fileSize ?? 0) / 1024 / 1024;
    const secs = Math.round(asset.duration ?? 0);
    setVideo({
      url,
      label: [
        secs
          ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
          : null,
        mb ? `${mb.toFixed(1)} MB` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    });
  };

  const addPhotos = async (camera: boolean) => {
    const room = PROBLEM_MAX_PHOTOS - photos.length;
    if (room <= 0) return;
    const fromPicker = (await pickPhotos(camera, room)).slice(0, room);
    if (!fromPicker.length) return;
    const checks = fromPicker.map(photoProblem);
    const assets = fromPicker.filter((_, n) => !checks[n]);
    const refused = checks.find((p): p is string => !!p);
    if (!assets.length) {
      if (refused) toast(refused, { important: true });
      return;
    }
    setUploading('photos');
    const urls = (
      await Promise.all(
        assets.map(a => uploadPhoto(a, PROBLEM_EVIDENCE_FOLDER)),
      )
    ).filter((u): u is string => !!u);
    setUploading(null);
    if (urls.length < assets.length)
      toast('Some photos failed to upload - please try again.', {
        important: true,
      });
    else if (refused) toast(refused, { important: true });
    setPhotos(cur => [...cur, ...urls].slice(0, PROBLEM_MAX_PHOTOS));
  };

  const submit = async () => {
    setError(null);
    if (problems.length) return toast(problems[0], { important: true });
    setBusy(true);
    const r = await reportProblem({
      orderId,
      itemIds: chosen.map(i => i.id),
      reason: reason!,
      note,
      videoUrl: video!.url,
      photoUrls: photos,
    });
    setBusy(false);
    if ('error' in r) return setError(r.error);
    setResult(r);
    queryClient.invalidateQueries({ queryKey: ['problem-reports', orderId] });
  };

  if (result)
    return (
      <Sheet visible={visible} title="Report a problem" onClose={onClose}>
        <View style={styles.done}>
          <CheckCircle2 size={40} color={colors.primary} />
          <Serif style={styles.doneTitle}>Problem reported</Serif>
          <Sans style={styles.small}>Your ticket number is</Sans>
          <Text selectable style={styles.ticket}>
            {result.ticket}
          </Text>
          <Sans style={styles.doneText}>
            {result.ackSent
              ? "We've emailed it to you too. "
              : 'Please note your ticket number. '}
            Our team and the boutique have your video and photos, and we'll get
            back to you within 48 hours. Please keep the piece, its tag and the
            packaging as they are until then.
          </Sans>
          <Button label="Done" onPress={onClose} style={styles.doneButton} />
        </View>
      </Sheet>
    );

  return (
    <Sheet
      visible={visible}
      title="Report a problem"
      onClose={onClose}
      scroll
      footer={
        <View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            label={busy ? 'Sending...' : 'Submit report'}
            onPress={submit}
            disabled={busy || !!uploading}
          />
        </View>
      }
    >
      <Sans style={styles.small}>
        Damaged, wrong or missing piece, or a measurement more than 1 inch off?
        Tell us within {PROBLEM_REPORT_WINDOW_HOURS} hours of delivery
        {closesAt ? ` (until ${formatDateTimeInWords(closesAt)})` : ''}, with
        your unboxing video and photos.
      </Sans>
      <View style={styles.warn}>
        <AlertTriangle size={16} color="#B45309" />
        <Text style={styles.warnText}>
          The <Text style={styles.strong}>unboxing video</Text> and at least one{' '}
          <Text style={styles.strong}>photo</Text> are needed: the video of
          opening the parcel, and photos that show the problem clearly. Keep the
          tag on and the packaging until we get back to you.
        </Text>
      </View>

      <Text style={styles.label}>Which piece?</Text>
      {items.map(i => {
        const on = !!picked[i.id];
        return (
          <Touch
            key={i.id}
            style={styles.item}
            onPress={() => setPicked(p => ({ ...p, [i.id]: !p[i.id] }))}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
          >
            <View style={[styles.box, on && styles.boxOn]}>
              {on ? (
                <Check
                  size={13}
                  color={colors.primaryForeground}
                  strokeWidth={3}
                />
              ) : null}
            </View>
            {i.image ? (
              <Image source={{ uri: i.image }} style={styles.thumb} />
            ) : (
              <View style={styles.thumb} />
            )}
            <View style={styles.flex}>
              <Text style={styles.itemName} numberOfLines={2}>
                {i.product_title}
              </Text>
              <Sans style={styles.small}>
                {[i.size && `Size ${i.size}`, i.color, `Qty ${i.quantity}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Sans>
            </View>
          </Touch>
        );
      })}

      <Text style={styles.label}>What's the problem?</Text>
      {PROBLEM_REASONS.map(r => {
        const on = reason === r.value;
        return (
          <Touch
            key={r.value}
            style={styles.reason}
            onPress={() => setReason(r.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
          >
            <View style={[styles.radio, on && styles.radioOn]}>
              {on ? <View style={styles.radioDot} /> : null}
            </View>
            <Text style={styles.reasonText}>{r.label}</Text>
          </Touch>
        );
      })}

      <Text style={styles.label}>Unboxing video (required)</Text>
      <Sans style={styles.small}>One video, {VIDEO_FORMATS}, up to 50 MB.</Sans>
      {video ? (
        <View style={styles.videoRow}>
          <Video size={18} color={colors.primary} />
          <Text style={styles.videoText}>
            Video added{video.label ? ` · ${video.label}` : ''}
          </Text>
          <Touch
            hitSlop={8}
            onPress={() => setVideo(null)}
            accessibilityLabel="Remove video"
          >
            <X size={16} color={colors.mutedForeground} />
          </Touch>
        </View>
      ) : uploading === 'video' ? (
        <View style={styles.videoRow}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.videoText}>Uploading video...</Text>
        </View>
      ) : (
        <View style={styles.addRow}>
          <Touch
            style={styles.addVideo}
            onPress={() => addVideo(true)}
            disabled={!!uploading}
          >
            <Camera size={16} color={colors.primary} />
            <Text style={styles.addVideoText}>Record</Text>
          </Touch>
          <Touch
            style={styles.addVideo}
            onPress={() => addVideo(false)}
            disabled={!!uploading}
          >
            <Video size={16} color={colors.primary} />
            <Text style={styles.addVideoText}>From gallery</Text>
          </Touch>
        </View>
      )}

      <Text style={styles.label}>
        Photos (at least {PROBLEM_MIN_PHOTOS}, up to {PROBLEM_MAX_PHOTOS})
      </Text>
      <Sans style={styles.small}>
        {PHOTO_FORMATS} · large photos are compressed automatically
      </Sans>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.photos}
      >
        {photos.map(url => (
          <View key={url}>
            <Image source={{ uri: url }} style={styles.photo} />
            <Touch
              hitSlop={6}
              style={styles.remove}
              onPress={() => setPhotos(cur => cur.filter(u => u !== url))}
              accessibilityLabel="Remove photo"
            >
              <X size={12} color={colors.ivory} />
            </Touch>
          </View>
        ))}
        {photos.length < PROBLEM_MAX_PHOTOS ? (
          <>
            <Touch
              style={styles.addPhoto}
              onPress={() => addPhotos(true)}
              disabled={!!uploading}
              accessibilityLabel="Take a photo"
            >
              <Camera size={20} color={colors.primary} />
              <Text style={styles.addText}>Camera</Text>
            </Touch>
            <Touch
              style={styles.addPhoto}
              onPress={() => addPhotos(false)}
              disabled={!!uploading}
              accessibilityLabel="Choose photos"
            >
              <ImagePlus size={20} color={colors.primary} />
              <Text style={styles.addText}>Gallery</Text>
            </Touch>
          </>
        ) : null}
        {uploading === 'photos' ? (
          <ActivityIndicator color={colors.primary} style={styles.spinner} />
        ) : null}
      </ScrollView>

      <Text style={styles.label}>Note</Text>
      <TextInput
        value={note}
        onChangeText={t => {
          setNote(t);
          setError(null);
        }}
        multiline
        maxLength={PROBLEM_NOTE_MAX}
        placeholder="What's wrong, and where on the piece?"
        placeholderTextColor={colors.mutedForeground}
        style={styles.note}
        textAlignVertical="top"
      />
      <Sans style={[styles.small, styles.count]}>
        {noteLength < PROBLEM_NOTE_MIN
          ? `${PROBLEM_NOTE_MIN - noteLength} more characters needed`
          : `${noteLength} / ${PROBLEM_NOTE_MAX}`}
      </Sans>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontFamily: fonts.sansSemi },
  small: {
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 2,
    lineHeight: 18,
  },
  warn: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
  },
  warnText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: '#92400E',
  },
  label: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
    marginTop: 16,
    marginBottom: 8,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  thumb: { width: 40, height: 50, backgroundColor: colors.ivory },
  itemName: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  box: {
    width: 18,
    height: 18,
    borderWidth: 1.5,
    borderColor: colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  reasonText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.primary },
  radioDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.ivory,
  },
  videoText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.foreground,
  },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  addVideo: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
  },
  addVideoText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.primary,
  },
  photos: { gap: 8, alignItems: 'center', marginTop: 8 },
  photo: { width: 64, height: 64, backgroundColor: colors.muted },
  remove: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(27,22,19,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhoto: {
    width: 64,
    height: 64,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  addText: { fontFamily: fonts.sans, fontSize: 10, color: colors.primary },
  spinner: { marginLeft: 6 },
  note: {
    minHeight: 90,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 10,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
  },
  count: { textAlign: 'right' },
  error: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginBottom: 10,
    lineHeight: 20,
  },
  done: { alignItems: 'center', paddingVertical: 8 },
  doneTitle: { fontSize: 24, marginTop: 12, marginBottom: 4 },
  ticket: {
    fontFamily: fonts.sansSemi,
    fontSize: 24,
    letterSpacing: 2,
    color: colors.primary,
    marginVertical: 10,
  },
  doneText: {
    textAlign: 'center',
    color: colors.mutedForeground,
    lineHeight: 21,
  },
  doneButton: { alignSelf: 'stretch', marginTop: 20 },
});
