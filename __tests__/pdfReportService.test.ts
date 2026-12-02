import { Directory } from 'expo-file-system';
import type { ConsultaConResultados } from '../src/data';
import type { Paciente } from '../src/domain';
import {
  NOMBRE_CARPETA_DESCARGAS,
  esCarpetaKidoLogDescargas,
  guardarReportePdfEnDispositivo,
  resolverCarpetaKidoLogDescargas,
} from '../src/services/pdfReportService';

const mockStorageMap = new Map<string, string>();
const mockCreatedDirs: string[] = [];
const mockWrittenFiles: Array<{ uri: string; bytesLength: number }> = [];
const mockDirBehavior: Record<
  string,
  { children?: Array<{ uri: string }>; throwOnList?: boolean }
> = {};
const mockPickerState: { pickedUri: string | null } = { pickedUri: null };

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStorageMap.get(key) ?? null),
    setItem: jest.fn(async (key: string, val: string) => {
      mockStorageMap.set(key, val);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStorageMap.delete(key);
    }),
  },
}));

jest.mock('expo-file-system', () => {
  class FakeFile {
    uri: string;
    constructor(baseOrUri: string | { uri: string }, name?: string) {
      this.uri =
        typeof baseOrUri === 'string'
          ? baseOrUri
          : `${baseOrUri.uri.replace(/\/+$/, '')}/${name ?? 'archivo.pdf'}`;
    }
    create() {}
    write(bytes: Uint8Array) {
      mockWrittenFiles.push({ uri: this.uri, bytesLength: bytes.length });
    }
    async move() {}
    async bytes() {
      return new Uint8Array([1, 2, 3]);
    }
  }

  class FakeDirectory {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    list() {
      const cfg = mockDirBehavior[this.uri];
      if (cfg?.throwOnList) {
        throw new Error('Permiso revocado');
      }
      return (cfg?.children ?? []).map((c) => new FakeDirectory(c.uri));
    }
    createFile(name: string) {
      return new FakeFile(`${this.uri.replace(/\/+$/, '')}/${encodeURIComponent(name)}`);
    }
    createDirectory(name: string) {
      const childUri = `${this.uri.replace(/\/+$/, '')}%2F${encodeURIComponent(name)}`;
      mockCreatedDirs.push(childUri);
      const prev = mockDirBehavior[this.uri]?.children ?? [];
      mockDirBehavior[this.uri] = {
        ...(mockDirBehavior[this.uri] ?? {}),
        children: [...prev, { uri: childUri }],
      };
      return new FakeDirectory(childUri);
    }
    static pickDirectoryAsync = jest.fn(async () => {
      if (!mockPickerState.pickedUri) {
        throw new Error('The file picker was cancelled by the user');
      }
      return new FakeDirectory(mockPickerState.pickedUri);
    });
  }

  return {
    Directory: FakeDirectory,
    File: FakeFile,
    Paths: { cache: 'file:///cache' },
  };
});

jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ base64: 'JVBERi0xLjQK' })),
  printAsync: jest.fn(async () => {}),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));

jest.mock('../src/services/pdfHtmlTemplate', () => ({
  construirHtmlReporteClinico: jest.fn(() => '<html><body>Reporte</body></html>'),
  construirHtmlPrevisualizacionPdf: jest.fn((html: string) => html),
  construirNombreArchivoPdf: jest.fn(() => 'GAM-001_2026-12-01.pdf'),
}));

const pacienteStub = {
  id_paciente: 'p-1',
  folio_clinico: 'GAM-001',
  nombre: 'Mateo Ruiz',
  sexo: 'M',
  fecha_nacimiento: '2025-05-18',
} as Paciente;

const detalleStub = {
  consulta: {
    id_consulta: 'c-1',
    fecha_consulta: '2026-12-01',
  },
  resultados: [],
} as unknown as ConsultaConResultados;

describe('pdfReportService — carpeta automática KidoLog Descargas', () => {
  beforeEach(() => {
    mockStorageMap.clear();
    mockCreatedDirs.length = 0;
    mockWrittenFiles.length = 0;
    mockPickerState.pickedUri = null;
    for (const k of Object.keys(mockDirBehavior)) {
      delete mockDirBehavior[k];
    }
    (Directory.pickDirectoryAsync as jest.Mock).mockClear();
  });

  it('reconoce URIs de KidoLog Descargas tanto SAF como file://', () => {
    expect(
      esCarpetaKidoLogDescargas(
        'content://com.android.externalstorage.documents/tree/primary%3ADownload/document/primary%3ADownload%2FKidoLog%20Descargas',
      ),
    ).toBe(true);
    expect(esCarpetaKidoLogDescargas('file:///storage/emulated/0/Download/KidoLog%20Descargas/')).toBe(
      true,
    );
    expect(
      esCarpetaKidoLogDescargas(
        'content://com.android.externalstorage.documents/tree/primary%3ADownload',
      ),
    ).toBe(false);
  });

  it('crea automáticamente la subcarpeta KidoLog Descargas y no la duplica si ya existe', () => {
    const base = new Directory(
      'content://com.android.externalstorage.documents/tree/primary%3ADownload',
    );
    const primera = resolverCarpetaKidoLogDescargas(base);
    expect(primera.carpetaNombre).toBe(NOMBRE_CARPETA_DESCARGAS);
    expect(mockCreatedDirs).toHaveLength(1);

    const segunda = resolverCarpetaKidoLogDescargas(base);
    expect(segunda.carpetaNombre).toBe(NOMBRE_CARPETA_DESCARGAS);
    expect(mockCreatedDirs).toHaveLength(1);
  });

  it('no anida KidoLog Descargas si la carpeta seleccionada ya es KidoLog Descargas', () => {
    const yaEs = new Directory(
      'content://com.android.externalstorage.documents/tree/primary%3AKidoLog%20Descargas',
    );
    const res = resolverCarpetaKidoLogDescargas(yaEs);
    expect(res.carpeta.uri).toBe(yaEs.uri);
    expect(mockCreatedDirs).toHaveLength(0);
  });

  it('persiste la carpeta base elegida la primera vez y guarda directo en usos posteriores', async () => {
    mockPickerState.pickedUri =
      'content://com.android.externalstorage.documents/tree/primary%3ADocuments';

    const r1 = await guardarReportePdfEnDispositivo({
      paciente: pacienteStub,
      detalle: detalleStub,
    });
    expect(r1.guardado).toBe(true);
    expect(r1.carpetaNombre).toBe(NOMBRE_CARPETA_DESCARGAS);
    expect(Directory.pickDirectoryAsync).toHaveBeenCalledTimes(1);
    expect(mockCreatedDirs).toHaveLength(1);

    const r2 = await guardarReportePdfEnDispositivo({
      paciente: pacienteStub,
      detalle: detalleStub,
    });
    expect(r2.guardado).toBe(true);
    expect(r2.carpetaNombre).toBe(NOMBRE_CARPETA_DESCARGAS);
    expect(Directory.pickDirectoryAsync).toHaveBeenCalledTimes(1);
    expect(mockWrittenFiles.some((f) => f.uri.includes('GAM-001_2026-12-01.pdf'))).toBe(true);
  });
});
