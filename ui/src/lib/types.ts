export type Kind = 'jurnal' | 'tp';

export interface Act {
  cmid: string;
  type: 'quiz' | 'assign';
  title: string;
  section: string;
  modul: number | null;
  kelas: string | null;
}

export interface FileRef {
  url: string;
  name: string;
  ext: string;
  nim: string | null;
  code: string | null;
}

export interface Rec {
  kind: Kind;
  cmid: string;
  modul: number | null;
  kelas: string | null;
  title: string;
  nim: string;
  name: string;
  status: string;
  grade: string;
  rating: number | null;
  ratingText: string;
  files: FileRef[];
  codes: string[];
}

export interface ClassifiedRec extends Rec {
  cls: 'mine' | 'other' | 'unknown';
}

export interface Prefs {
  codes: string;
  nims: string;
  includeUnknown: boolean;
  pdf: boolean;
  zip: boolean;
  other: boolean;
  skipDone: boolean;
}

export type Level = 'ok' | 'warn' | 'err' | '';

export interface Ctl {
  cancelled: () => boolean;
  log: (msg: string, level?: Level) => void;
  progress: (done: number, total: number, label: string) => void;
}
