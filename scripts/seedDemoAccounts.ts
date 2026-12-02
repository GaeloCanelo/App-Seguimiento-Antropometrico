declare function require(moduleId: string): unknown;
declare const process: {
  env: Record<string, string | undefined>;
  argv: string[];
  cwd: () => string;
  exit: (code?: number) => never;
};

const crypto = require('node:crypto') as {
  createHash: (alg: string) => {
    update: (data: string) => { digest: () => Uint8Array };
  };
};
const fs = require('node:fs') as {
  existsSync: (p: string) => boolean;
  readFileSync: (p: string, enc: 'utf8') => string;
};
const path = require('node:path') as {
  join: (...parts: string[]) => string;
  resolve: (...parts: string[]) => string;
};
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  collection,
  doc,
  getDocs,
  getFirestore,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type { ConsultaRemotaDoc, PacienteRemotoDoc } from '../src/data/sync/syncTypes';
import {
  CodigoIndicador,
  Medico,
  PosicionMedicion,
  ResultadoIndicador,
  Sexo,
  evaluarConsultaAntropometrica,
} from '../src/domain';

interface SeedConsultaInput {
  fecha_consulta: string;
  peso_kg: number;
  longitud_talla_cm: number;
  perimetro_cefalico_cm: number;
  posicion_medicion: PosicionMedicion;
  atipico_confirmado?: boolean;
}

interface SeedPacienteInput {
  folio_clinico: string;
  nombre: string;
  sexo: Sexo;
  fecha_nacimiento: string;
  consultas: SeedConsultaInput[];
}

interface SeedCuentaInput {
  etiqueta: string;
  correo: string;
  nombre: string;
  apellidos: string;
  pacientes: SeedPacienteInput[];
}

const FECHA_REFERENCIA_DEMO = '2026-12-01';

/**
 * La contraseña de las cuentas demo NUNCA se versiona: se lee exclusivamente de
 * SEED_DEMO_PASSWORD (archivo .env local, ignorado por git, o variable de entorno).
 */
function obtenerPasswordDemo(): string {
  const password = process.env.SEED_DEMO_PASSWORD?.trim() ?? '';
  if (password.length < 8) {
    throw new Error(
      'Falta SEED_DEMO_PASSWORD (mínimo 8 caracteres, igual que el inicio de sesión de la app). Defínela en tu .env local o como variable de entorno antes de sembrar las cuentas demo.',
    );
  }
  return password;
}

const CUENTAS_DEMO: SeedCuentaInput[] = [
  {
    etiqueta: 'Niño Sano · Seguimiento longitudinal normal',
    correo: 'sofia.ramirez@kidolog.demo',
    nombre: 'Sofía',
    apellidos: 'Ramírez Mendoza',
    pacientes: [
      {
        folio_clinico: 'GAM-001',
        nombre: 'Mateo Ruiz Hernández',
        sexo: 'M',
        fecha_nacimiento: '2025-05-18',
        consultas: [
          { fecha_consulta: '2025-08-18', peso_kg: 6.4, longitud_talla_cm: 61.5, perimetro_cefalico_cm: 40.6, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2025-11-18', peso_kg: 7.9, longitud_talla_cm: 67.6, perimetro_cefalico_cm: 43.2, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-02-18', peso_kg: 8.9, longitud_talla_cm: 72.1, perimetro_cefalico_cm: 44.6, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-05-18', peso_kg: 9.7, longitud_talla_cm: 75.8, perimetro_cefalico_cm: 45.4, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-08-18', peso_kg: 10.4, longitud_talla_cm: 79.1, perimetro_cefalico_cm: 46.1, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-11-18', peso_kg: 11.1, longitud_talla_cm: 82.3, perimetro_cefalico_cm: 46.8, posicion_medicion: 'ACOSTADO' },
        ],
      },
      {
        folio_clinico: 'GAM-002',
        nombre: 'Sofía López Díaz',
        sexo: 'F',
        fecha_nacimiento: '2026-06-01',
        consultas: [
          { fecha_consulta: '2026-09-01', peso_kg: 5.8, longitud_talla_cm: 60.0, perimetro_cefalico_cm: 39.6, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-12-01', peso_kg: 7.3, longitud_talla_cm: 65.8, perimetro_cefalico_cm: 42.1, posicion_medicion: 'ACOSTADO' },
        ],
      },
      {
        folio_clinico: 'GAM-003',
        nombre: 'Diego Morales Castro',
        sexo: 'M',
        fecha_nacimiento: '2023-09-10',
        consultas: [
          { fecha_consulta: '2026-06-10', peso_kg: 14.6, longitud_talla_cm: 95.8, perimetro_cefalico_cm: 49.4, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-11-25', peso_kg: 15.2, longitud_talla_cm: 97.6, perimetro_cefalico_cm: 49.8, posicion_medicion: 'DE_PIE' },
        ],
      },
    ],
  },
  {
    etiqueta: 'Control DIT · Alertas clínicas y valor atípico',
    correo: 'carlos.mendoza@kidolog.demo',
    nombre: 'Carlos',
    apellidos: 'Mendoza Herrera',
    pacientes: [
      {
        folio_clinico: 'GAM-001',
        nombre: 'Valentina Ortiz Pérez',
        sexo: 'F',
        fecha_nacimiento: '2024-11-15',
        consultas: [
          { fecha_consulta: '2026-03-15', peso_kg: 8.1, longitud_talla_cm: 73.2, perimetro_cefalico_cm: 44.2, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-07-15', peso_kg: 8.6, longitud_talla_cm: 76.4, perimetro_cefalico_cm: 44.9, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-11-28', peso_kg: 9.0, longitud_talla_cm: 79.1, perimetro_cefalico_cm: 45.4, posicion_medicion: 'DE_PIE' },
        ],
      },
      {
        folio_clinico: 'GAM-002',
        nombre: 'Santiago Herrera Cruz',
        sexo: 'M',
        fecha_nacimiento: '2023-03-20',
        consultas: [
          { fecha_consulta: '2026-04-20', peso_kg: 19.2, longitud_talla_cm: 98.5, perimetro_cefalico_cm: 50.6, posicion_medicion: 'DE_PIE' },
          { fecha_consulta: '2026-08-20', peso_kg: 20.6, longitud_talla_cm: 100.4, perimetro_cefalico_cm: 50.9, posicion_medicion: 'DE_PIE' },
          { fecha_consulta: '2026-11-20', peso_kg: 21.8, longitud_talla_cm: 101.8, perimetro_cefalico_cm: 51.1, posicion_medicion: 'DE_PIE' },
        ],
      },
      {
        folio_clinico: 'GAM-003',
        nombre: 'Camila Flores Vega',
        sexo: 'F',
        fecha_nacimiento: '2025-10-01',
        consultas: [
          { fecha_consulta: '2026-06-01', peso_kg: 8.2, longitud_talla_cm: 69.5, perimetro_cefalico_cm: 44.0, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-09-01', peso_kg: 9.1, longitud_talla_cm: 73.2, perimetro_cefalico_cm: 45.0, posicion_medicion: 'ACOSTADO' },
          {
            fecha_consulta: '2026-11-29',
            peso_kg: 17.5,
            longitud_talla_cm: 76.0,
            perimetro_cefalico_cm: 45.6,
            posicion_medicion: 'ACOSTADO',
            atipico_confirmado: true,
          },
        ],
      },
    ],
  },
  {
    etiqueta: 'Jornada Mixta · Recién nacido, preescolar y búsqueda',
    correo: 'elena.vargas@kidolog.demo',
    nombre: 'Elena',
    apellidos: 'Vargas Torres',
    pacientes: [
      {
        folio_clinico: 'GAM-001',
        nombre: 'Lucas Jiménez Navarro',
        sexo: 'M',
        fecha_nacimiento: '2026-11-10',
        consultas: [
          { fecha_consulta: '2026-11-28', peso_kg: 2.45, longitud_talla_cm: 44.2, perimetro_cefalico_cm: 33.4, posicion_medicion: 'ACOSTADO' },
        ],
      },
      {
        folio_clinico: 'GAM-002',
        nombre: 'Renata Silva Chávez',
        sexo: 'F',
        fecha_nacimiento: '2022-01-15',
        consultas: [
          { fecha_consulta: '2026-06-15', peso_kg: 17.6, longitud_talla_cm: 106.8, perimetro_cefalico_cm: 50.1, posicion_medicion: 'DE_PIE' },
          { fecha_consulta: '2026-11-27', peso_kg: 18.4, longitud_talla_cm: 109.2, perimetro_cefalico_cm: 50.4, posicion_medicion: 'DE_PIE' },
        ],
      },
      {
        folio_clinico: 'GAM-003',
        nombre: 'Emiliano Rojas Méndez',
        sexo: 'M',
        fecha_nacimiento: '2025-02-10',
        consultas: [
          { fecha_consulta: '2026-07-10', peso_kg: 11.4, longitud_talla_cm: 82.0, perimetro_cefalico_cm: 47.4, posicion_medicion: 'ACOSTADO' },
          { fecha_consulta: '2026-11-26', peso_kg: 12.1, longitud_talla_cm: 85.4, perimetro_cefalico_cm: 48.0, posicion_medicion: 'DE_PIE' },
        ],
      },
      {
        folio_clinico: 'GAM-004',
        nombre: 'Lucía Castillo Romero',
        sexo: 'F',
        fecha_nacimiento: '2024-06-20',
        consultas: [
          { fecha_consulta: '2026-11-24', peso_kg: 13.0, longitud_talla_cm: 89.8, perimetro_cefalico_cm: 48.2, posicion_medicion: 'DE_PIE' },
        ],
      },
    ],
  },
];

function deterministicUuid(seed: string): string {
  const digest = crypto.createHash('sha256').update(seed).digest();
  const bytes = Array.from(digest.slice(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

function findRepoRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'package.json'))) return cwd;
  return path.resolve('.');
}

function loadDotEnvIfNeeded(repoRoot: string): void {
  const envPath = path.join(repoRoot, '.env');
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function initNodeFirebase(): { app: FirebaseApp; auth: Auth; firestore: Firestore } {
  const cfg = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
  };
  if (!cfg.apiKey || !cfg.projectId || !cfg.appId) {
    throw new Error('Faltan variables EXPO_PUBLIC_FIREBASE_* en .env o entorno.');
  }
  const app = getApps().length > 0 ? getApp() : initializeApp(cfg);
  return { app, auth: getAuth(app), firestore: getFirestore(app) };
}

async function clearMedicoSubcollections(firestore: Firestore, uid: string): Promise<void> {
  const [pacSnap, conSnap] = await Promise.all([
    getDocs(collection(firestore, 'medicos', uid, 'pacientes')),
    getDocs(collection(firestore, 'medicos', uid, 'consultas')),
  ]);
  const allRefs = [...conSnap.docs.map((d) => d.ref), ...pacSnap.docs.map((d) => d.ref)];
  for (let i = 0; i < allRefs.length; i += 400) {
    const batch = writeBatch(firestore);
    for (const ref of allRefs.slice(i, i + 400)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

function buildSeedRecordsForAccount(account: SeedCuentaInput, uid: string) {
  let stepMs = 0;
  const baseTs = Date.parse('2026-12-01T08:00:00.000Z');
  const nextIso = () => new Date(baseTs + (stepMs += 1000)).toISOString();

  const medicoDoc: Medico = {
    uid_medico: uid,
    correo: account.correo,
    nombre: account.nombre,
    apellidos: account.apellidos,
    creado_en: nextIso(),
    actualizado_en: nextIso(),
  };

  const pacientesDocs: PacienteRemotoDoc[] = [];
  const consultasDocs: ConsultaRemotaDoc[] = [];
  const summaryLines: string[] = [];

  for (const p of account.pacientes) {
    const idPaciente = deterministicUuid(`kidolog:demo:${account.correo}:${p.folio_clinico}`);
    const creadoP = nextIso();
    pacientesDocs.push({
      id_paciente: idPaciente,
      uid_medico: uid,
      folio_clinico: p.folio_clinico,
      nombre: p.nombre,
      sexo: p.sexo,
      fecha_nacimiento: p.fecha_nacimiento,
      creado_en: creadoP,
      actualizado_en: creadoP,
      eliminado_en: null,
      revision_remota: 1,
      confirmado_servidor_en: creadoP,
    });

    for (const c of p.consultas) {
      const ev = evaluarConsultaAntropometrica({
        sexo: p.sexo,
        fecha_nacimiento: p.fecha_nacimiento,
        fecha_consulta: c.fecha_consulta,
        peso_kg: c.peso_kg,
        longitud_talla_cm: c.longitud_talla_cm,
        perimetro_cefalico_cm: c.perimetro_cefalico_cm,
        posicion_medicion: c.posicion_medicion,
        fecha_hoy: FECHA_REFERENCIA_DEMO,
      });

      if (c.atipico_confirmado && !ev.hay_atipicos) {
        throw new Error(`Consulta esperada atípica no disparó umbral: ${p.nombre} (${c.fecha_consulta})`);
      }

      const idConsulta = deterministicUuid(
        `kidolog:demo:${account.correo}:${p.folio_clinico}:${c.fecha_consulta}`,
      );
      const creadoC = nextIso();
      const mapaResultados = {} as Record<CodigoIndicador, Omit<ResultadoIndicador, 'id_consulta'>>;
      for (const r of ev.resultados) {
        mapaResultados[r.codigo_indicador] = {
          codigo_indicador: r.codigo_indicador,
          estado: r.estado,
          puntaje_z: r.puntaje_z,
          percentil: r.percentil,
          clasificacion: r.clasificacion,
          es_atipico: r.es_atipico,
          motivo_no_aplica: r.motivo_no_aplica,
        };
      }

      consultasDocs.push({
        id_consulta: idConsulta,
        id_paciente: idPaciente,
        id_conjunto: ev.id_conjunto,
        fecha_consulta: c.fecha_consulta,
        peso_kg: c.peso_kg,
        longitud_talla_cm: c.longitud_talla_cm,
        perimetro_cefalico_cm: c.perimetro_cefalico_cm,
        posicion_medicion: c.posicion_medicion,
        edad_dias: ev.edad_dias,
        longitud_talla_ajustada_cm: ev.longitud_talla_ajustada_cm,
        imc: ev.imc,
        atipico_confirmado: Boolean(c.atipico_confirmado && ev.hay_atipicos),
        version_motor: ev.version_motor,
        calculado_en: creadoC,
        creado_en: creadoC,
        actualizado_en: creadoC,
        eliminado_en: null,
        revision_remota: 1,
        confirmado_servidor_en: creadoC,
        resultados: mapaResultados,
      });

      const resumenZ = ev.resultados
        .map((r) => `${r.codigo_indicador}:${r.puntaje_z === null ? 'NA' : r.puntaje_z.toFixed(2)}`)
        .join(' ');
      summaryLines.push(
        `  - ${p.folio_clinico} ${p.nombre} (${c.fecha_consulta}, ${ev.edad_texto}, aj=${ev.ajuste_aplicado_cm}cm, atip=${ev.hay_atipicos}): ${resumenZ}`,
      );
    }
  }

  return { medicoDoc, pacientesDocs, consultasDocs, summaryLines };
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const repoRoot = findRepoRoot();
  loadDotEnvIfNeeded(repoRoot);

  console.log(dryRun ? '=== DRY RUN (solo validación local AnthroEngine) ===' : '=== SEMBRADO DEMO KIDOLOG (Firebase Auth + Firestore) ===');

  let auth: Auth | null = null;
  let firestore: Firestore | null = null;
  let passwordDemo = '';
  if (!dryRun) {
    passwordDemo = obtenerPasswordDemo();
    const fb = initNodeFirebase();
    auth = fb.auth;
    firestore = fb.firestore;
  }

  for (const acc of CUENTAS_DEMO) {
    console.log(`\n> ${acc.nombre} ${acc.apellidos} <${acc.correo}> — ${acc.etiqueta}`);
    if (dryRun || !auth || !firestore) {
      const { pacientesDocs, consultasDocs, summaryLines } = buildSeedRecordsForAccount(acc, 'dry-run-uid');
      console.log(`  Validados ${pacientesDocs.length} pacientes y ${consultasDocs.length} consultas:`);
      for (const l of summaryLines) console.log(l);
      continue;
    }

    let uid = '';
    try {
      const cred = await createUserWithEmailAndPassword(auth, acc.correo, passwordDemo);
      uid = cred.user.uid;
      console.log(`  [Auth] Usuario creado (uid: ${uid})`);
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      if (code === 'auth/email-already-in-use') {
        const cred = await signInWithEmailAndPassword(auth, acc.correo, passwordDemo);
        uid = cred.user.uid;
        console.log(`  [Auth] Usuario existente autenticado (uid: ${uid}); limpiando datos previos...`);
      } else {
        throw err;
      }
    }

    await clearMedicoSubcollections(firestore, uid);
    const { medicoDoc, pacientesDocs, consultasDocs, summaryLines } = buildSeedRecordsForAccount(acc, uid);

    await setDoc(doc(firestore, 'medicos', uid), medicoDoc);
    const batch = writeBatch(firestore);
    for (const p of pacientesDocs) {
      batch.set(doc(firestore, 'medicos', uid, 'pacientes', p.id_paciente), p);
    }
    for (const c of consultasDocs) {
      batch.set(doc(firestore, 'medicos', uid, 'consultas', c.id_consulta), c);
    }
    await batch.commit();
    await signOut(auth);

    console.log(`  [Firestore] Subidos ${pacientesDocs.length} pacientes y ${consultasDocs.length} consultas:`);
    for (const l of summaryLines) console.log(l);
  }

  console.log('\nProceso completado correctamente.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Error al ejecutar seedDemoAccounts:', err);
  process.exit(1);
});
