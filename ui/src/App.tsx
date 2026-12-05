import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {CheckboxList, CheckboxListItem} from '@astryxdesign/core/CheckboxList';
import {Collapsible} from '@astryxdesign/core/Collapsible';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Heading} from '@astryxdesign/core/Heading';
import {HStack} from '@astryxdesign/core/HStack';
import {Layout, LayoutContent, LayoutHeader} from '@astryxdesign/core/Layout';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {ScrollableArea} from '@astryxdesign/core/ScrollableArea';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {ToggleButton, ToggleButtonGroup} from '@astryxdesign/core/ToggleButton';
import {VStack} from '@astryxdesign/core/VStack';
import {
  DEFAULT_PREFS,
  classify,
  detectCourse,
  downloadFiles,
  exportCsv,
  filesToGet,
  isIncluded,
  loadCourse,
  scanActivity,
  store,
} from './lib/engine';
import {isDemo} from './lib/demo';
import type {Act, ClassifiedRec, Ctl, Kind, Level, Prefs, Rec} from './lib/types';

type Course = {id: string; name: string; tabId: number};
type LogLine = {time: string; msg: string; level: Level};

const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : '-');

export function App() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [prefsReady, setPrefsReady] = useState(false);
  const [course, setCourse] = useState<Course | null>(null);
  const [notice, setNotice] = useState<string | null>('Mendeteksi matkul…');
  const [acts, setActs] = useState<Act[]>([]);
  const [kind, setKind] = useState<Kind>('jurnal');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [byAct, setByAct] = useState<Map<string, Rec[]>>(new Map());
  const [recs, setRecs] = useState<ClassifiedRec[]>([]);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<{done: number; total: number; label: string} | null>(null);
  const [scanInfo, setScanInfo] = useState<{index: number; total: number; title: string} | null>(null);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const courseIdRef = useRef<string | null>(null);

  // ---------- preferensi ----------
  useEffect(() => {
    store.get<Prefs>('prefs').then((p) => {
      if (p) setPrefs({...DEFAULT_PREFS, ...p});
      setPrefsReady(true);
    });
  }, []);
  useEffect(() => {
    if (prefsReady) store.set('prefs', prefs);
  }, [prefs, prefsReady]);
  const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs((p) => ({...p, [k]: v}));

  // ---------- matkul yang sedang dibuka ----------
  const refresh = useCallback(async (force = false) => {
    const d = await detectCourse();
    if (d.ok === false) {
      if (!courseIdRef.current) setNotice(d.message);
      return;
    }
    if (!force && courseIdRef.current === d.courseId) return;
    courseIdRef.current = d.courseId;
    setNotice('Memuat matkul…');
    setByAct(new Map());
    setSel(new Set());
    setError(null);
    try {
      const c = await loadCourse(d.tabId, d.courseId);
      setCourse({id: d.courseId, name: c.name, tabId: d.tabId});
      setActs(c.acts);
      setNotice(null);
      setLogs((l) => [{time: new Date().toLocaleTimeString('id-ID'), msg: `Matkul dimuat: ${c.name}, ${c.acts.length} aktivitas`, level: 'ok'}, ...l]);
    } catch (e: any) {
      courseIdRef.current = null;
      setNotice(String(e.message || e));
    }
  }, []);

  useEffect(() => {
    refresh(true);
    if (isDemo) return;
    let timer: number;
    const soon = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => refresh(false), 400);
    };
    const onUpdated = (_id: number, info: {status?: string}) => info.status === 'complete' && soon();
    chrome.tabs.onActivated.addListener(soon);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.tabs.onActivated.removeListener(soon);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [refresh]);

  // ---------- klasifikasi ----------
  useEffect(() => {
    if (!course) return;
    const all = [...byAct.values()].flat();
    classify(all, course.id, prefs).then(setRecs);
  }, [byAct, course, prefs.codes, prefs.nims]);

  const included = useMemo(() => recs.filter((r) => isIncluded(r, prefs)), [recs, prefs]);
  const fileCount = useMemo(() => filesToGet(included, prefs).length, [included, prefs]);

  // ---------- kontrol proses ----------
  const makeCtl = (): Ctl => ({
    cancelled: () => cancelRef.current,
    log: (msg, level = '') => setLogs((l) => [{time: new Date().toLocaleTimeString('id-ID'), msg, level}, ...l].slice(0, 200)),
    progress: (done, total, label) => setProg({done, total, label}),
  });

  const visible = useMemo(
    () =>
      acts
        .filter((a) => a.type === (kind === 'jurnal' ? 'quiz' : 'assign'))
        .sort((a, b) => (a.modul ?? 999) - (b.modul ?? 999) || a.title.localeCompare(b.title)),
    [acts, kind],
  );
  const groups = useMemo(() => {
    const m = new Map<string, Act[]>();
    visible.forEach((a) => {
      const key = a.modul != null ? `Modul ${a.modul}` : a.section || 'Lainnya';
      m.set(key, [...(m.get(key) || []), a]);
    });
    return [...m.entries()];
  }, [visible]);
  const kelasList = useMemo(() => [...new Set(visible.map((a) => a.kelas).filter(Boolean) as string[])].sort(), [visible]);
  const selectedKelas = kelasList.filter((k) => visible.filter((a) => a.kelas === k).every((a) => sel.has(a.cmid)));
  const selectedCount = visible.filter((a) => sel.has(a.cmid)).length;

  const toggleKelas = (values: string[]) => {
    setSel((cur) => {
      const next = new Set(cur);
      kelasList.forEach((k) =>
        visible.filter((a) => a.kelas === k).forEach((a) => (values.includes(k) ? next.add(a.cmid) : next.delete(a.cmid))),
      );
      return next;
    });
  };

  const scan = async () => {
    const chosen = visible.filter((a) => sel.has(a.cmid));
    if (!chosen.length || !course) return;
    cancelRef.current = false;
    setBusy(true);
    setError(null);
    const ctl = makeCtl();
    if (!prefs.codes.trim()) ctl.log('Kode asprak kosong: semua praktikan berstatus tidak terklasifikasi.', 'warn');
    try {
      const next = new Map(byAct);
      for (let i = 0; i < chosen.length; i++) {
        const act = chosen[i];
        if (cancelRef.current) break;
        setScanInfo({index: i + 1, total: chosen.length, title: act.title});
        const r = await scanActivity(course.tabId, course.id, act, ctl);
        next.set(act.cmid, r);
        setByAct(new Map(next));
        ctl.log(`${r.length} praktikan terbaca`, 'ok');
      }
      ctl.log(cancelRef.current ? 'Pemindaian dibatalkan.' : 'Pemindaian selesai.', cancelRef.current ? 'warn' : 'ok');
    } catch (e: any) {
      setError(String(e.message || e));
      ctl.log(String(e.message || e), 'err');
    }
    setBusy(false);
    setProg(null);
    setScanInfo(null);
  };

  const download = async () => {
    if (!course) return;
    cancelRef.current = false;
    setBusy(true);
    await downloadFiles(included, course.id, course.name, prefs, makeCtl());
    setBusy(false);
    setProg(null);
  };

  const csv = async () => {
    if (!course) return;
    await exportCsv(included, course.name, kind, makeCtl());
  };

  // ---------- tabel ringkasan ----------
  const summary = useMemo(
    () =>
      [...byAct.keys()].map((cmid) => {
        const act = acts.find((a) => a.cmid === cmid)!;
        const rs = recs.filter((r) => r.cmid === cmid);
        const count = (c: ClassifiedRec['cls']) => rs.filter((r) => r.cls === c).length;
        const ratings = rs.filter((r) => isIncluded(r, prefs)).map((r) => r.rating).filter((x): x is number => x != null);
        return {
          id: cmid,
          name: `${act.modul != null ? `M${act.modul} ` : ''}${act.kelas || 'TP'}`,
          total: rs.length,
          mine: count('mine'),
          other: count('other'),
          unknown: count('unknown'),
          rating: act.type === 'quiz' ? avg(ratings) : '-',
        };
      }),
    [byAct, recs, acts, prefs],
  );

  // ---------- tampilan ----------
  if (!course) {
    return (
      <Layout>
        <EmptyState title="Buka matkul di LMS" description={notice ?? ''} />
      </Layout>
    );
  }

  return (
    <Layout
      header={
        <LayoutHeader hasDivider padding={4}>
          <VStack gap={0.5}>
            <Heading level={2}>{course.name}</Heading>
            <Text color="secondary" size="sm">
              {acts.length} aktivitas dibaca dari matkul ini
            </Text>
          </VStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={6}>
            {notice && <Banner status="info" title={notice} />}

            <VStack gap={3}>
              <Heading level={3}>Pengaturan</Heading>
              <TextInput
                label="Kode asprak"
                description="Pisahkan dengan koma bila lebih dari satu."
                placeholder="contoh: ZDA"
                value={prefs.codes}
                onChange={(v) => setPref('codes', v)}
              />
              <Collapsible defaultIsOpen={false} trigger={<Text>NIM praktikan tambahan</Text>}>
                <TextArea
                  label="Daftar NIM"
                  isLabelHidden
                  rows={3}
                  placeholder="Satu NIM per baris atau dipisah koma"
                  description="NIM juga terisi otomatis dari jurnal yang sudah dipindai."
                  value={prefs.nims}
                  onChange={(v) => setPref('nims', v)}
                />
              </Collapsible>
            </VStack>

            <VStack gap={3}>
              <Heading level={3}>Pilih data</Heading>
              <SegmentedControl label="Jenis data" value={kind} onChange={(v) => setKind(v as Kind)} layout="fill">
                <SegmentedControlItem value="jurnal" label="Jurnal" />
                <SegmentedControlItem value="tp" label="TP" />
              </SegmentedControl>

              {kind === 'jurnal' && kelasList.length > 0 && (
                <ToggleButtonGroup label="Kelas" type="multiple" size="sm" value={selectedKelas} onChange={(v) => toggleKelas(v as string[])}>
                  {kelasList.map((k) => (
                    <ToggleButton key={k} value={k} label={k} />
                  ))}
                </ToggleButtonGroup>
              )}

              <HStack gap={2} align="center">
                <Button size="sm" label="Pilih semua" onClick={() => setSel((s) => new Set([...s, ...visible.map((a) => a.cmid)]))} />
                <Button size="sm" label="Kosongkan" onClick={() => setSel((s) => new Set([...s].filter((id) => !visible.some((a) => a.cmid === id))))} />
                <Text color="secondary" size="sm">
                  {selectedCount} dipilih
                </Text>
              </HStack>

              <ScrollableArea label="Daftar aktivitas" height={260}>
                <VStack gap={3}>
                  {groups.length === 0 && <Text color="secondary">Tidak ada aktivitas jenis ini di matkul ini.</Text>}
                  {groups.map(([name, items]) => (
                    <CheckboxList
                      key={name}
                      label={name}
                      density="compact"
                      value={items.filter((a) => sel.has(a.cmid)).map((a) => a.cmid)}
                      onChange={(values) =>
                        setSel((cur) => {
                          const next = new Set(cur);
                          items.forEach((a) => next.delete(a.cmid));
                          values.forEach((id) => next.add(id));
                          return next;
                        })
                      }>
                      {items.map((a) => (
                        <CheckboxListItem key={a.cmid} value={a.cmid} label={a.title} />
                      ))}
                    </CheckboxList>
                  ))}
                </VStack>
              </ScrollableArea>
            </VStack>

            <VStack gap={3}>
              <Heading level={3}>Pindai</Heading>
              {error && <Banner status="error" title="Pemindaian berhenti" description={error} isDismissable onDismiss={() => setError(null)} />}
              <HStack gap={2}>
                <Button variant="primary" label="Pindai" isLoading={busy} isDisabled={selectedCount === 0} onClick={scan} />
                {busy && <Button label="Batal" onClick={() => (cancelRef.current = true)} />}
              </HStack>
              {busy && scanInfo && (
                <VStack gap={1.5}>
                  <Text color="secondary" size="sm">
                    Aktivitas {scanInfo.index} dari {scanInfo.total}: {scanInfo.title}
                  </Text>
                  <ProgressBar
                    label="Seluruh aktivitas"
                    value={scanInfo.index - 1 + (prog && prog.total ? prog.done / prog.total : 0)}
                    max={scanInfo.total}
                  />
                </VStack>
              )}
              {prog && <ProgressBar label={prog.label} value={prog.done} max={Math.max(prog.total, 1)} hasValueLabel formatValueLabel={(v, m) => `${prog.label} ${v}/${m}`} />}
            </VStack>

            {byAct.size > 0 && (
              <VStack gap={3}>
                <Heading level={3}>Hasil</Heading>
                {recs.length === 0 && (
                  <Banner
                    status="info"
                    title="Belum ada data"
                    description="Aktivitas yang dipilih belum punya attempt atau pengumpulan, misalnya jurnal yang belum dikerjakan."
                  />
                )}
                {recs.length > 0 && included.length === 0 && (
                  <Banner
                    status="warning"
                    title="Tidak ada praktikan yang cocok"
                    description={
                      prefs.codes.trim()
                        ? `Tidak ada berkas dengan kode ${prefs.codes.trim().toUpperCase()}. Periksa kode asprak, atau sertakan yang tidak terklasifikasi.`
                        : 'Isi kode asprak di bagian Pengaturan, lalu hasilnya akan terfilter.'
                    }
                  />
                )}
                <Table
                  density="compact"
                  idKey="id"
                  data={summary}
                  columns={[
                    {key: 'name', header: 'Aktivitas', width: proportional(1, {minWidth: 76})},
                    {key: 'total', header: 'Total', align: 'end', width: pixel(60)},
                    {key: 'mine', header: 'Saya', align: 'end', width: pixel(60)},
                    {key: 'other', header: 'Lain', align: 'end', width: pixel(54)},
                    {key: 'unknown', header: '?', align: 'end', width: pixel(36)},
                    {key: 'rating', header: 'Rating', align: 'end', width: pixel(72)},
                  ]}
                />
                <Text color="secondary" size="sm">
                  Saya: kode asprak cocok atau NIM ada di daftar. ?: belum bisa diklasifikasi.
                </Text>

                <VStack gap={2}>
                  <CheckboxInput label="Sertakan yang tidak terklasifikasi" value={prefs.includeUnknown} onChange={(v) => setPref('includeUnknown', v)} />
                  <HStack gap={4} wrap="wrap">
                    <CheckboxInput label="PDF" value={prefs.pdf} onChange={(v) => setPref('pdf', v)} />
                    <CheckboxInput label="ZIP" value={prefs.zip} onChange={(v) => setPref('zip', v)} />
                    <CheckboxInput label="Lainnya" value={prefs.other} onChange={(v) => setPref('other', v)} />
                  </HStack>
                  <CheckboxInput label="Lewati file yang pernah diunduh" value={prefs.skipDone} onChange={(v) => setPref('skipDone', v)} />
                </VStack>

                <HStack gap={2}>
                  <Button variant="primary" label={`Unduh file (${fileCount})`} isDisabled={busy || fileCount === 0} onClick={download} />
                  <Button label="Ekspor CSV" isDisabled={busy || included.length === 0} onClick={csv} />
                </HStack>

                <Collapsible defaultIsOpen trigger={<Text>Praktikan terpilih ({included.length})</Text>}>
                  <ScrollableArea label="Praktikan terpilih" height={260}>
                    <Table
                      density="compact"
                      idKey="id"
                      textOverflow="truncate"
                      hasHover
                      data={included.slice(0, 400).map((r, i) => ({
                        id: `${r.cmid}-${r.nim}-${i}`,
                        nim: r.nim,
                        name: r.name,
                        where: `${r.kelas ? r.kelas.slice(-2) : 'TP'}·M${r.modul ?? '?'}`,
                        rating: r.rating ?? '-',
                      }))}
                      emptyState={<EmptyState isCompact title="Belum ada praktikan terpilih" description="Isi kode asprak, atau sertakan yang tidak terklasifikasi." />}
                      columns={[
                        {key: 'nim', header: 'NIM', width: pixel(120)},
                        {key: 'name', header: 'Nama', width: proportional(1, {minWidth: 56})},
                        {key: 'where', header: 'Kls', width: pixel(60)},
                        {key: 'rating', header: 'Rating', align: 'end', width: pixel(64)},
                      ]}
                    />
                  </ScrollableArea>
                </Collapsible>
              </VStack>
            )}

            <Collapsible defaultIsOpen={false} trigger={<Text>Log ({logs.length})</Text>}>
              <ScrollableArea label="Log" height={180}>
                <VStack gap={1}>
                  {logs.map((l, i) => (
                    <Text key={i} size="sm" color={l.level === 'err' ? 'primary' : 'secondary'}>
                      {l.time} {l.level === 'err' ? 'Gagal: ' : ''}
                      {l.msg}
                    </Text>
                  ))}
                </VStack>
              </ScrollableArea>
            </Collapsible>
          </VStack>
        </LayoutContent>
      }
    />
  );
}
