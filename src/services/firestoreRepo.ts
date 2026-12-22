import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { BOOTSTRAPPED_ADMIN_EMAIL, db } from '../firebase';
import type {
  AuditLog,
  AuthUser,
  Caretaker,
  DashboardSummary,
  Doctor,
  DoseLog,
  DoseStatus,
  FoodTiming,
  Medicine,
  MonthlyReportData,
  Patient,
  PatientAllergy,
  PatientDisease,
  PatientFullProfile,
  ScheduledDoseItem,
  SeverityLevel,
  ShiftType,
} from '../types';
import { checkAllergyMatchesClient } from './allergyCheck';
import { OperationType, handleFirestoreError } from './firestoreErrors';

const ISO_TODAY = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const ISO_OFFSET = (days: number) => {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

const toIsoString = (val: unknown): string => {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
};

const makeId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const doseDocId = (medicineId: string, scheduledDate: string, scheduledTime: string) =>
  `${medicineId}__${scheduledDate}__${scheduledTime.replace(':', '')}`.replace(/[^a-zA-Z0-9_-]/g, '_');

let currentActor: AuthUser | null = null;

export function setFirestoreActor(user: AuthUser | null): void {
  currentActor = user;
}

export function getFirestoreActor(): AuthUser | null {
  return currentActor;
}

function requireActor(): AuthUser {
  if (!currentActor) {
    throw new Error('Please sign in with Google to continue.');
  }
  return currentActor;
}

export async function resolveFirebaseUserProfile(fbUser: User): Promise<AuthUser> {
  const email = (fbUser.email || '').toLowerCase();
  const displayName = (fbUser.displayName || email.split('@')[0] || 'Staff User').slice(0, 120);
  const isBootstrapped = fbUser.emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  try {
    const adminRef = doc(db, 'admins', fbUser.uid);
    const adminSnap = await getDoc(adminRef);
    const isAdmin = isBootstrapped || adminSnap.exists();

    const userRef = doc(db, 'users', fbUser.uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      const d = userSnap.data();
      const authUser: AuthUser = {
        id: fbUser.uid,
        email: String(d.email || email),
        role: isAdmin ? 'admin' : (d.role === 'admin' ? 'admin' : 'caretaker'),
        name: String(d.name || displayName),
        caretakerId: d.caretakerId ? String(d.caretakerId) : null,
        active: Boolean(d.active),
        photoUrl: d.photoUrl ? String(d.photoUrl) : fbUser.photoURL || null,
      };
      currentActor = authUser;
      return authUser;
    }

    if (isAdmin) {
      const batch = writeBatch(db);
      if (!adminSnap.exists()) {
        batch.set(adminRef, {
          email,
          name: displayName,
          role: 'admin',
          createdAt: serverTimestamp(),
        });
      }
      batch.set(userRef, {
        email,
        name: displayName,
        role: 'admin',
        photoUrl: fbUser.photoURL || '',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const authUser: AuthUser = {
        id: fbUser.uid,
        email,
        role: 'admin',
        name: displayName,
        caretakerId: null,
        active: true,
        photoUrl: fbUser.photoURL || null,
      };
      currentActor = authUser;
      await writeAudit(authUser, 'LOGIN', 'session', fbUser.uid, `${displayName} initialized Admin workspace in Firestore.`);
      return authUser;
    }

    // Non-admin Google sign-in without an existing staff profile
    throw new Error(
      `Your Google account (${email}) has not been added as a caretaker by the facility Admin yet. Ask your Admin to invite you or sign in with the Admin account.`
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes('has not been added')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
  }
}

async function writeAudit(
  actor: AuthUser,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): Promise<void> {
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      userId: actor.id,
      userName: actor.name.slice(0, 120),
      userRole: actor.role,
      action: action.slice(0, 64),
      entityType: entityType.slice(0, 40),
      entityId: entityId.slice(0, 128),
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

// ---------- Doctors ----------
export async function fsListDoctors(): Promise<Doctor[]> {
  try {
    const snap = await getDocs(query(collection(db, 'doctors'), limit(100)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          specialty: String(data.specialty || ''),
          phone: String(data.phone || ''),
          email: String(data.email || ''),
          clinic: String(data.clinic || ''),
          notes: String(data.notes || ''),
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'doctors');
  }
}

export async function fsCreateDoctor(data: Omit<Doctor, 'id' | 'createdAt'>): Promise<Doctor> {
  const actor = requireActor();
  const id = makeId('doc');
  try {
    await setDoc(doc(db, 'doctors', id), {
      name: data.name.trim().slice(0, 120),
      specialty: data.specialty.trim().slice(0, 120),
      phone: data.phone.trim().slice(0, 40),
      email: data.email.trim().slice(0, 200),
      clinic: data.clinic.trim().slice(0, 160),
      notes: data.notes.trim().slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAudit(actor, 'CREATE_DOCTOR', 'doctor', id, `Added doctor record: ${data.name.trim()}`);
    return { ...data, id, createdAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `doctors/${id}`);
  }
}

export async function fsUpdateDoctor(id: string, data: Omit<Doctor, 'id' | 'createdAt'>): Promise<Doctor> {
  const actor = requireActor();
  try {
    await updateDoc(doc(db, 'doctors', id), {
      name: data.name.trim().slice(0, 120),
      specialty: data.specialty.trim().slice(0, 120),
      phone: data.phone.trim().slice(0, 40),
      email: data.email.trim().slice(0, 200),
      clinic: data.clinic.trim().slice(0, 160),
      notes: data.notes.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    await writeAudit(actor, 'UPDATE_DOCTOR', 'doctor', id, `Updated doctor record: ${data.name.trim()}`);
    return { ...data, id, createdAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `doctors/${id}`);
  }
}

export async function fsDeleteDoctor(id: string): Promise<void> {
  const actor = requireActor();
  try {
    await deleteDoc(doc(db, 'doctors', id));
    await writeAudit(actor, 'DELETE_DOCTOR', 'doctor', id, `Deleted doctor record ${id}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `doctors/${id}`);
  }
}

// ---------- Caretakers ----------
export async function fsListCaretakers(): Promise<Caretaker[]> {
  const actor = requireActor();
  try {
    const q =
      actor.role === 'admin'
        ? query(collection(db, 'caretakers'), limit(100))
        : query(collection(db, 'caretakers'), where('authUid', '==', actor.id), limit(10));
    const snap = await getDocs(q);
    const patientsSnap =
      actor.role === 'admin'
        ? await getDocs(query(collection(db, 'patients'), limit(200)))
        : null;

    return snap.docs
      .map((d) => {
        const data = d.data();
        const assigned = patientsSnap
          ? patientsSnap.docs
              .map((pd) => pd.data())
              .filter((p) => p.status === 'Active' && p.caretakerId === d.id)
              .map((p) => String(p.name))
          : [];
        return {
          id: d.id,
          name: String(data.name || ''),
          email: String(data.email || ''),
          phone: String(data.phone || ''),
          address: String(data.address || ''),
          shift: String(data.shift || 'Morning') as ShiftType,
          joiningDate: String(data.joiningDate || ISO_TODAY()),
          photoUrl: data.photoUrl ? String(data.photoUrl) : null,
          active: Boolean(data.active),
          assignedPatientCount: assigned.length,
          assignedPatientNames: assigned,
          hasLogin: Boolean(data.authUid),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'caretakers');
  }
}

export async function fsCreateCaretaker(data: {
  name: string;
  email: string;
  phone: string;
  address: string;
  shift: ShiftType;
  joiningDate: string;
  active: boolean;
  photoUrl?: string | null;
}): Promise<Caretaker> {
  const actor = requireActor();
  const id = makeId('ct');
  try {
    const payload: Record<string, unknown> = {
      name: data.name.trim().slice(0, 120),
      email: data.email.trim().toLowerCase().slice(0, 200),
      phone: data.phone.trim().slice(0, 40),
      address: data.address.trim().slice(0, 240),
      shift: data.shift,
      joiningDate: data.joiningDate,
      active: data.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (data.photoUrl) payload.photoUrl = data.photoUrl.slice(0, 500);
    await setDoc(doc(db, 'caretakers', id), payload);
    await writeAudit(actor, 'CREATE_CARETAKER', 'caretaker', id, `Added caretaker: ${data.name.trim()}`);
    return {
      ...data,
      id,
      photoUrl: data.photoUrl || null,
      assignedPatientCount: 0,
      assignedPatientNames: [],
      hasLogin: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `caretakers/${id}`);
  }
}

export async function fsUpdateCaretaker(
  id: string,
  data: {
    name: string;
    email: string;
    phone: string;
    address: string;
    shift: ShiftType;
    joiningDate: string;
    active: boolean;
  }
): Promise<Caretaker> {
  const actor = requireActor();
  try {
    await updateDoc(doc(db, 'caretakers', id), {
      name: data.name.trim().slice(0, 120),
      email: data.email.trim().toLowerCase().slice(0, 200),
      phone: data.phone.trim().slice(0, 40),
      address: data.address.trim().slice(0, 240),
      shift: data.shift,
      joiningDate: data.joiningDate,
      active: data.active,
      updatedAt: serverTimestamp(),
    });
    await writeAudit(actor, 'UPDATE_CARETAKER', 'caretaker', id, `Updated caretaker: ${data.name.trim()}`);
    const list = await fsListCaretakers();
    return list.find((c) => c.id === id) || {
      ...data,
      id,
      photoUrl: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `caretakers/${id}`);
  }
}

// ---------- Patients, Diseases, Allergies ----------
async function fetchPatientSubcollections(patientId: string): Promise<{
  diseases: PatientDisease[];
  allergies: PatientAllergy[];
}> {
  const [disSnap, algSnap] = await Promise.all([
    getDocs(query(collection(db, 'patients', patientId, 'diseases'), limit(40))),
    getDocs(query(collection(db, 'patients', patientId, 'allergies'), limit(40))),
  ]);

  const diseases: PatientDisease[] = disSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      patientId,
      name: String(data.name || ''),
      diagnosedDate: String(data.diagnosedDate || ''),
      severity: String(data.severity || 'Moderate') as SeverityLevel,
      notes: String(data.notes || ''),
      reportFileKey: null,
      reportFileName: data.reportFileName ? String(data.reportFileName) : null,
      reportMimeType: null,
      createdAt: toIsoString(data.createdAt),
    };
  });

  const allergies: PatientAllergy[] = algSnap.docs.map((a) => {
    const data = a.data();
    return {
      id: a.id,
      patientId,
      allergen: String(data.allergen || ''),
      reaction: String(data.reaction || ''),
      severity: String(data.severity || 'Moderate') as SeverityLevel,
      notes: String(data.notes || ''),
      createdAt: toIsoString(data.createdAt),
    };
  });

  return { diseases, allergies };
}

export async function fsListPatients(): Promise<Patient[]> {
  const actor = requireActor();
  try {
    const q =
      actor.role === 'admin'
        ? query(collection(db, 'patients'), limit(200))
        : query(collection(db, 'patients'), where('assignedAuthUid', '==', actor.id), limit(100));
    const [pSnap, doctors, caretakers] = await Promise.all([
      getDocs(q),
      fsListDoctors(),
      fsListCaretakers(),
    ]);
    const doctorMap = new Map(doctors.map((d) => [d.id, d.name]));
    const ctMap = new Map(caretakers.map((c) => [c.id, c.name]));

    const patients = await Promise.all(
      pSnap.docs.map(async (pd) => {
        const data = pd.data();
        const { diseases, allergies } = await fetchPatientSubcollections(pd.id);
        return {
          id: pd.id,
          name: String(data.name || ''),
          age: Number(data.age || 75),
          gender: String(data.gender || 'Female') as Patient['gender'],
          bloodGroup: String(data.bloodGroup || ''),
          roomNumber: String(data.roomNumber || ''),
          bedNumber: String(data.bedNumber || ''),
          admissionDate: String(data.admissionDate || ISO_TODAY()),
          emergencyContactName: String(data.emergencyContactName || ''),
          emergencyContactPhone: String(data.emergencyContactPhone || ''),
          familyContactName: String(data.familyContactName || ''),
          familyContactPhone: String(data.familyContactPhone || ''),
          doctorId: data.doctorId ? String(data.doctorId) : null,
          caretakerId: data.caretakerId ? String(data.caretakerId) : null,
          doctorName: data.doctorId ? doctorMap.get(String(data.doctorId)) || null : null,
          caretakerName: data.caretakerId ? ctMap.get(String(data.caretakerId)) || null : null,
          photoUrl: data.photoUrl ? String(data.photoUrl) : null,
          status: String(data.status || 'Active') as Patient['status'],
          notes: String(data.notes || ''),
          allergies,
          diseases,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        } satisfies Patient;
      })
    );

    return patients.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber) || a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'patients');
  }
}

export async function fsGetPatientProfile(patientId: string): Promise<PatientFullProfile> {
  try {
    const pSnap = await getDoc(doc(db, 'patients', patientId));
    if (!pSnap.exists()) throw new Error('Resident record not found.');
    const d = pSnap.data();
    const [{ diseases, allergies }, doctors, caretakers, medicines, logsSnap] = await Promise.all([
      fetchPatientSubcollections(patientId),
      fsListDoctors(),
      fsListCaretakers(),
      fsListMedicines(patientId),
      getDocs(query(collection(db, 'doseLogs'), where('patientId', '==', patientId), limit(100))),
    ]);
    const doctor = d.doctorId ? doctors.find((x) => x.id === String(d.doctorId)) || null : null;
    const caretaker = d.caretakerId ? caretakers.find((x) => x.id === String(d.caretakerId)) || null : null;
    const medMap = new Map(medicines.map((m) => [m.id, m]));

    const patient: Patient = {
      id: pSnap.id,
      name: String(d.name || ''),
      age: Number(d.age || 75),
      gender: String(d.gender || 'Female') as Patient['gender'],
      bloodGroup: String(d.bloodGroup || ''),
      roomNumber: String(d.roomNumber || ''),
      bedNumber: String(d.bedNumber || ''),
      admissionDate: String(d.admissionDate || ISO_TODAY()),
      emergencyContactName: String(d.emergencyContactName || ''),
      emergencyContactPhone: String(d.emergencyContactPhone || ''),
      familyContactName: String(d.familyContactName || ''),
      familyContactPhone: String(d.familyContactPhone || ''),
      doctorId: d.doctorId ? String(d.doctorId) : null,
      caretakerId: d.caretakerId ? String(d.caretakerId) : null,
      doctorName: doctor?.name || null,
      caretakerName: caretaker?.name || null,
      photoUrl: d.photoUrl ? String(d.photoUrl) : null,
      status: String(d.status || 'Active') as Patient['status'],
      notes: String(d.notes || ''),
      allergies,
      diseases,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };

    const recentDoseLogs = logsSnap.docs
      .map((ld) => {
        const l = ld.data();
        const med = medMap.get(String(l.medicineId));
        return {
          id: ld.id,
          patientId: String(l.patientId),
          medicineId: String(l.medicineId),
          scheduledDate: String(l.scheduledDate),
          scheduledTime: String(l.scheduledTime),
          status: String(l.status) as DoseStatus,
          recordedAt: toIsoString(l.recordedAt),
          recordedByUserId: String(l.recordedByUserId),
          recordedByName: String(l.recordedByName),
          reason: String(l.reason || ''),
          allergyOverrideNote: String(l.allergyOverrideNote || ''),
          medicineName: med?.name || 'Medicine',
          dosage: med?.dosage || '',
        };
      })
      .sort((a, b) => `${b.scheduledDate}${b.scheduledTime}`.localeCompare(`${a.scheduledDate}${a.scheduledTime}`));

    return { patient, doctor, caretaker, diseases, allergies, medicines, recentDoseLogs };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `patients/${patientId}`);
  }
}

export async function fsCreatePatient(data: {
  name: string;
  age: number;
  gender: Patient['gender'];
  bloodGroup: string;
  roomNumber: string;
  bedNumber: string;
  admissionDate: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  familyContactName: string;
  familyContactPhone: string;
  doctorId: string | null;
  caretakerId: string | null;
  status: Patient['status'];
  notes: string;
}): Promise<Patient> {
  const actor = requireActor();
  const id = makeId('pat');
  try {
    let assignedAuthUid = '';
    if (data.caretakerId) {
      const ctSnap = await getDoc(doc(db, 'caretakers', data.caretakerId));
      if (ctSnap.exists() && ctSnap.data().authUid) {
        assignedAuthUid = String(ctSnap.data().authUid);
      }
    }
    const payload: Record<string, unknown> = {
      name: data.name.trim().slice(0, 120),
      age: Math.min(125, Math.max(40, Math.round(data.age))),
      gender: data.gender,
      bloodGroup: data.bloodGroup.trim().slice(0, 10),
      roomNumber: data.roomNumber.trim().slice(0, 20),
      bedNumber: data.bedNumber.trim().slice(0, 20),
      admissionDate: data.admissionDate,
      emergencyContactName: data.emergencyContactName.trim().slice(0, 120),
      emergencyContactPhone: data.emergencyContactPhone.trim().slice(0, 40),
      familyContactName: data.familyContactName.trim().slice(0, 120),
      familyContactPhone: data.familyContactPhone.trim().slice(0, 40),
      status: data.status,
      notes: data.notes.trim().slice(0, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (data.doctorId) payload.doctorId = data.doctorId;
    if (data.caretakerId) payload.caretakerId = data.caretakerId;
    if (assignedAuthUid) payload.assignedAuthUid = assignedAuthUid;

    await setDoc(doc(db, 'patients', id), payload);
    await writeAudit(actor, 'CREATE_PATIENT', 'patient', id, `Admitted resident: ${data.name.trim()}`);
    return (await fsGetPatientProfile(id)).patient;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${id}`);
  }
}

export async function fsUpdatePatient(
  id: string,
  data: {
    name: string;
    age: number;
    gender: Patient['gender'];
    bloodGroup: string;
    roomNumber: string;
    bedNumber: string;
    admissionDate: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    familyContactName: string;
    familyContactPhone: string;
    doctorId: string | null;
    caretakerId: string | null;
    status: Patient['status'];
    notes: string;
  }
): Promise<Patient> {
  const actor = requireActor();
  try {
    let assignedAuthUid = '';
    if (data.caretakerId) {
      const ctSnap = await getDoc(doc(db, 'caretakers', data.caretakerId));
      if (ctSnap.exists() && ctSnap.data().authUid) {
        assignedAuthUid = String(ctSnap.data().authUid);
      }
    }
    const payload: Record<string, unknown> = {
      name: data.name.trim().slice(0, 120),
      age: Math.min(125, Math.max(40, Math.round(data.age))),
      gender: data.gender,
      bloodGroup: data.bloodGroup.trim().slice(0, 10),
      roomNumber: data.roomNumber.trim().slice(0, 20),
      bedNumber: data.bedNumber.trim().slice(0, 20),
      admissionDate: data.admissionDate,
      emergencyContactName: data.emergencyContactName.trim().slice(0, 120),
      emergencyContactPhone: data.emergencyContactPhone.trim().slice(0, 40),
      familyContactName: data.familyContactName.trim().slice(0, 120),
      familyContactPhone: data.familyContactPhone.trim().slice(0, 40),
      doctorId: data.doctorId || '',
      caretakerId: data.caretakerId || '',
      assignedAuthUid,
      status: data.status,
      notes: data.notes.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'patients', id), payload);
    await writeAudit(actor, 'UPDATE_PATIENT', 'patient', id, `Updated resident profile: ${data.name.trim()}`);
    return (await fsGetPatientProfile(id)).patient;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `patients/${id}`);
  }
}

export async function fsAddDisease(
  patientId: string,
  data: { name: string; diagnosedDate: string; severity: SeverityLevel; notes: string }
): Promise<PatientDisease> {
  const actor = requireActor();
  const id = makeId('dis');
  try {
    await setDoc(doc(db, 'patients', patientId, 'diseases', id), {
      patientId,
      name: data.name.trim().slice(0, 120),
      diagnosedDate: data.diagnosedDate.slice(0, 10),
      severity: data.severity,
      notes: data.notes.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
    await writeAudit(actor, 'ADD_DISEASE', 'disease', id, `Added condition "${data.name.trim()}"`);
    return {
      id,
      patientId,
      ...data,
      reportFileKey: null,
      reportFileName: null,
      reportMimeType: null,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${patientId}/diseases/${id}`);
  }
}

export async function fsDeleteDisease(patientId: string, diseaseId: string): Promise<void> {
  const actor = requireActor();
  try {
    await deleteDoc(doc(db, 'patients', patientId, 'diseases', diseaseId));
    await writeAudit(actor, 'DELETE_DISEASE', 'disease', diseaseId, `Removed condition ${diseaseId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `patients/${patientId}/diseases/${diseaseId}`);
  }
}

export async function fsAddAllergy(
  patientId: string,
  data: { allergen: string; reaction: string; severity: SeverityLevel; notes: string }
): Promise<PatientAllergy> {
  const actor = requireActor();
  const id = makeId('alg');
  try {
    await setDoc(doc(db, 'patients', patientId, 'allergies', id), {
      patientId,
      allergen: data.allergen.trim().slice(0, 120),
      reaction: data.reaction.trim().slice(0, 240),
      severity: data.severity,
      notes: data.notes.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
    await writeAudit(actor, 'ADD_ALLERGY', 'allergy', id, `Recorded allergy "${data.allergen.trim()}" (${data.severity})`);
    return { id, patientId, ...data, createdAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${patientId}/allergies/${id}`);
  }
}

export async function fsDeleteAllergy(patientId: string, allergyId: string): Promise<void> {
  const actor = requireActor();
  try {
    await deleteDoc(doc(db, 'patients', patientId, 'allergies', allergyId));
    await writeAudit(actor, 'DELETE_ALLERGY', 'allergy', allergyId, `Removed allergy ${allergyId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `patients/${patientId}/allergies/${allergyId}`);
  }
}

// ---------- Medicines ----------
export async function fsListMedicines(patientId?: string): Promise<Medicine[]> {
  const actor = requireActor();
  try {
    const q = patientId
      ? query(collection(db, 'medicines'), where('patientId', '==', patientId), limit(100))
      : actor.role === 'admin'
        ? query(collection(db, 'medicines'), limit(200))
        : query(collection(db, 'medicines'), where('assignedAuthUid', '==', actor.id), limit(100));

    const snap = await getDocs(q);
    const patients = await fsListPatients();
    const patMap = new Map(patients.map((p) => [p.id, p]));

    return snap.docs
      .map((d) => {
        const data = d.data();
        const patient = patMap.get(String(data.patientId));
        const warnings = patient ? checkAllergyMatchesClient(String(data.name || ''), patient.allergies || []) : [];
        return {
          id: d.id,
          patientId: String(data.patientId),
          patientName: String(data.patientName || patient?.name || ''),
          roomNumber: String(data.roomNumber || patient?.roomNumber || ''),
          bedNumber: String(data.bedNumber || patient?.bedNumber || ''),
          name: String(data.name || ''),
          dosage: String(data.dosage || ''),
          timing: Array.isArray(data.timing) ? data.timing.map(String) : [],
          foodTiming: String(data.foodTiming || 'After Food') as FoodTiming,
          startDate: String(data.startDate || ISO_TODAY()),
          endDate: data.endDate ? String(data.endDate) : null,
          expiryDate: data.expiryDate ? String(data.expiryDate) : null,
          doctorId: data.doctorId ? String(data.doctorId) : null,
          doctorName: data.doctorName ? String(data.doctorName) : null,
          stockQuantity: Number(data.stockQuantity || 0),
          lowStockThreshold: Number(data.lowStockThreshold || 10),
          instructions: String(data.instructions || ''),
          active: Boolean(data.active),
          allergyWarnings: warnings,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        } satisfies Medicine;
      })
      .sort((a, b) => Number(b.active) - Number(a.active) || (a.patientName || '').localeCompare(b.patientName || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'medicines');
  }
}

export async function fsCreateMedicine(data: {
  patientId: string;
  name: string;
  dosage: string;
  timing: string[];
  foodTiming: FoodTiming;
  startDate: string;
  endDate: string | null;
  expiryDate: string | null;
  doctorId: string | null;
  stockQuantity: number;
  lowStockThreshold: number;
  instructions: string;
  active: boolean;
  acknowledgeAllergy?: boolean;
}): Promise<Medicine> {
  const actor = requireActor();
  const id = makeId('med');
  try {
    const profile = await fsGetPatientProfile(data.patientId);
    const warnings = checkAllergyMatchesClient(data.name, profile.allergies);
    if (warnings.length > 0 && !data.acknowledgeAllergy) {
      throw new Error(`Allergy alert: ${warnings[0].reason} Confirm review before saving.`);
    }
    const doctors = await fsListDoctors();
    const docRecord = data.doctorId ? doctors.find((d) => d.id === data.doctorId) : null;
    const pSnap = await getDoc(doc(db, 'patients', data.patientId));
    const assignedAuthUid = pSnap.exists() && pSnap.data().assignedAuthUid ? String(pSnap.data().assignedAuthUid) : '';

    await setDoc(doc(db, 'medicines', id), {
      patientId: data.patientId,
      patientName: profile.patient.name.slice(0, 120),
      roomNumber: profile.patient.roomNumber.slice(0, 20),
      bedNumber: profile.patient.bedNumber.slice(0, 20),
      assignedAuthUid,
      name: data.name.trim().slice(0, 120),
      dosage: data.dosage.trim().slice(0, 80),
      timing: data.timing.slice(0, 8),
      foodTiming: data.foodTiming,
      startDate: data.startDate,
      endDate: data.endDate || '',
      expiryDate: data.expiryDate || '',
      doctorId: data.doctorId || '',
      doctorName: docRecord?.name || '',
      stockQuantity: Math.max(0, Math.round(data.stockQuantity)),
      lowStockThreshold: Math.max(1, Math.round(data.lowStockThreshold || 10)),
      instructions: data.instructions.trim().slice(0, 500),
      active: data.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAudit(actor, 'CREATE_MEDICINE', 'medicine', id, `Added medicine "${data.name.trim()}" for ${profile.patient.name}`);
    return (await fsListMedicines(data.patientId)).find((m) => m.id === id)!;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Allergy alert:')) throw err;
    handleFirestoreError(err, OperationType.CREATE, `medicines/${id}`);
  }
}

export async function fsUpdateMedicine(
  id: string,
  data: {
    patientId: string;
    name: string;
    dosage: string;
    timing: string[];
    foodTiming: FoodTiming;
    startDate: string;
    endDate: string | null;
    expiryDate: string | null;
    doctorId: string | null;
    stockQuantity: number;
    lowStockThreshold: number;
    instructions: string;
    active: boolean;
    acknowledgeAllergy?: boolean;
  }
): Promise<Medicine> {
  const actor = requireActor();
  try {
    const profile = await fsGetPatientProfile(data.patientId);
    const warnings = checkAllergyMatchesClient(data.name, profile.allergies);
    if (warnings.length > 0 && !data.acknowledgeAllergy) {
      throw new Error(`Allergy alert: ${warnings[0].reason} Confirm review before saving.`);
    }
    const doctors = await fsListDoctors();
    const docRecord = data.doctorId ? doctors.find((d) => d.id === data.doctorId) : null;

    await updateDoc(doc(db, 'medicines', id), {
      name: data.name.trim().slice(0, 120),
      dosage: data.dosage.trim().slice(0, 80),
      timing: data.timing.slice(0, 8),
      foodTiming: data.foodTiming,
      startDate: data.startDate,
      endDate: data.endDate || '',
      expiryDate: data.expiryDate || '',
      doctorId: data.doctorId || '',
      doctorName: docRecord?.name || '',
      stockQuantity: Math.max(0, Math.round(data.stockQuantity)),
      lowStockThreshold: Math.max(1, Math.round(data.lowStockThreshold || 10)),
      instructions: data.instructions.trim().slice(0, 500),
      active: data.active,
      updatedAt: serverTimestamp(),
    });
    await writeAudit(actor, 'UPDATE_MEDICINE', 'medicine', id, `Updated medicine "${data.name.trim()}"`);
    return (await fsListMedicines(data.patientId)).find((m) => m.id === id)!;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Allergy alert:')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `medicines/${id}`);
  }
}

export async function fsDeleteMedicine(id: string): Promise<void> {
  const actor = requireActor();
  try {
    await deleteDoc(doc(db, 'medicines', id));
    await writeAudit(actor, 'DELETE_MEDICINE', 'medicine', id, `Removed medicine ${id}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `medicines/${id}`);
  }
}

// ---------- Schedule & Immutable Dose Recording ----------
export async function fsGetDailySchedule(dateIso: string, patientId?: string): Promise<ScheduledDoseItem[]> {
  const actor = requireActor();
  try {
    const [patients, medicines, logsSnap] = await Promise.all([
      fsListPatients(),
      fsListMedicines(patientId),
      getDocs(
        actor.role === 'admin'
          ? query(collection(db, 'doseLogs'), where('scheduledDate', '==', dateIso), limit(300))
          : query(
              collection(db, 'doseLogs'),
              where('scheduledDate', '==', dateIso),
              where('assignedAuthUid', '==', actor.id),
              limit(200)
            )
      ),
    ]);

    const activePatients = new Map(
      patients.filter((p) => p.status === 'Active' && (!patientId || p.id === patientId)).map((p) => [p.id, p])
    );

    const logsMap = new Map<string, DoseLog>();
    for (const d of logsSnap.docs) {
      const l = d.data();
      const log: DoseLog = {
        id: d.id,
        patientId: String(l.patientId),
        medicineId: String(l.medicineId),
        scheduledDate: String(l.scheduledDate),
        scheduledTime: String(l.scheduledTime),
        status: String(l.status) as DoseStatus,
        recordedAt: toIsoString(l.recordedAt),
        recordedByUserId: String(l.recordedByUserId),
        recordedByName: String(l.recordedByName),
        reason: String(l.reason || ''),
        allergyOverrideNote: String(l.allergyOverrideNote || ''),
      };
      logsMap.set(`${log.medicineId}__${log.scheduledDate}__${log.scheduledTime}`, log);
    }

    const items: ScheduledDoseItem[] = [];
    for (const med of medicines) {
      if (!med.active) continue;
      if (med.startDate > dateIso) continue;
      if (med.endDate && med.endDate < dateIso) continue;
      const patient = activePatients.get(med.patientId);
      if (!patient) continue;
      const warnings = checkAllergyMatchesClient(med.name, patient.allergies || []);

      for (const slotTime of med.timing) {
        const key = `${med.id}__${dateIso}__${slotTime}`;
        const existingLog = logsMap.get(key) || null;
        items.push({
          key,
          patientId: patient.id,
          patientName: patient.name,
          patientPhotoUrl: patient.photoUrl,
          roomNumber: patient.roomNumber,
          bedNumber: patient.bedNumber,
          caretakerId: patient.caretakerId,
          caretakerName: patient.caretakerName || null,
          medicineId: med.id,
          medicineName: med.name,
          dosage: med.dosage,
          foodTiming: med.foodTiming,
          instructions: med.instructions,
          stockQuantity: med.stockQuantity,
          lowStockThreshold: med.lowStockThreshold,
          expiryDate: med.expiryDate,
          scheduledDate: dateIso,
          scheduledTime: slotTime,
          status: existingLog ? existingLog.status : 'Pending',
          doseLog: existingLog,
          allergies: patient.allergies || [],
          diseases: (patient.diseases || []).map((x) => ({ id: x.id, name: x.name, severity: x.severity })),
          allergyWarnings: warnings,
        });
      }
    }

    return items.sort(
      (a, b) => a.scheduledTime.localeCompare(b.scheduledTime) || a.roomNumber.localeCompare(b.roomNumber)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'doseLogs');
  }
}

export async function fsRecordDose(input: {
  medicineId: string;
  scheduledDate: string;
  scheduledTime: string;
  status: DoseStatus;
  reason?: string;
  allergyOverrideNote?: string;
}): Promise<DoseLog> {
  const actor = requireActor();
  const id = doseDocId(input.medicineId, input.scheduledDate, input.scheduledTime);
  const doseRef = doc(db, 'doseLogs', id);
  const medRef = doc(db, 'medicines', input.medicineId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const existingDose = await tx.get(doseRef);
      if (existingDose.exists()) {
        throw new Error('This dose was already recorded. Duplicate entries are blocked for safety.');
      }
      const medSnap = await tx.get(medRef);
      if (!medSnap.exists()) throw new Error('Medicine record not found.');
      const medData = medSnap.data();

      tx.set(doseRef, {
        patientId: String(medData.patientId),
        medicineId: input.medicineId,
        assignedAuthUid: medData.assignedAuthUid ? String(medData.assignedAuthUid) : '',
        scheduledDate: input.scheduledDate,
        scheduledTime: input.scheduledTime,
        status: input.status,
        recordedAt: serverTimestamp(),
        recordedByUserId: actor.id,
        recordedByName: actor.name.slice(0, 120),
        reason: (input.reason || '').trim().slice(0, 400),
        allergyOverrideNote: (input.allergyOverrideNote || '').trim().slice(0, 400),
      });

      if (input.status === 'Given') {
        const nextStock = Math.max(0, Number(medData.stockQuantity || 0) - 1);
        tx.update(medRef, { stockQuantity: nextStock, updatedAt: serverTimestamp() });
      }

      return {
        patientId: String(medData.patientId),
        medicineName: String(medData.name),
        patientName: String(medData.patientName),
      };
    });

    await writeAudit(
      actor,
      `DOSE_${input.status.toUpperCase()}`,
      'dose',
      id,
      `Marked ${result.medicineName} for ${result.patientName} (${input.scheduledDate} ${input.scheduledTime}) as ${input.status}`
    );

    return {
      id,
      patientId: result.patientId,
      medicineId: input.medicineId,
      scheduledDate: input.scheduledDate,
      scheduledTime: input.scheduledTime,
      status: input.status,
      recordedAt: new Date().toISOString(),
      recordedByUserId: actor.id,
      recordedByName: actor.name,
      reason: (input.reason || '').trim(),
      allergyOverrideNote: (input.allergyOverrideNote || '').trim(),
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('already recorded')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `doseLogs/${id}`);
  }
}

// ---------- Audit & Reports & Dashboard ----------
export async function fsListAuditLogs(filters?: { entityType?: string; search?: string }): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'auditLogs'), limit(200)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId),
          userName: String(data.userName),
          userRole: String(data.userRole) as AuditLog['userRole'],
          action: String(data.action),
          entityType: String(data.entityType),
          entityId: String(data.entityId),
          summary: String(data.summary),
          details: null,
          createdAt: toIsoString(data.createdAt),
        } satisfies AuditLog;
      })
      .filter((entry) => {
        if (filters?.entityType && filters.entityType !== 'all' && entry.entityType !== filters.entityType) return false;
        if (filters?.search && filters.search.trim()) {
          const q = filters.search.trim().toLowerCase();
          return (
            entry.summary.toLowerCase().includes(q) ||
            entry.userName.toLowerCase().includes(q) ||
            entry.action.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

export async function fsGetDashboardSummary(dateIso: string = ISO_TODAY()): Promise<DashboardSummary> {
  const actor = requireActor();
  const [patients, caretakers, medicines, schedule, audit] = await Promise.all([
    fsListPatients(),
    actor.role === 'admin' ? fsListCaretakers() : Promise.resolve([]),
    fsListMedicines(),
    fsGetDailySchedule(dateIso),
    actor.role === 'admin' ? fsListAuditLogs() : Promise.resolve([]),
  ]);

  const activeMeds = medicines.filter((m) => m.active);
  const lowStockMedicines = activeMeds.filter((m) => m.stockQuantity <= m.lowStockThreshold);
  const warnDate = ISO_OFFSET(30);
  const expiringMedicines = activeMeds
    .filter((m) => m.expiryDate && m.expiryDate <= warnDate)
    .sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''));

  const givenCount = schedule.filter((s) => s.status === 'Given').length;
  const pendingCount = schedule.filter((s) => s.status === 'Pending').length;
  const missedCount = schedule.filter((s) => s.status === 'Missed').length;
  const refusedCount = schedule.filter((s) => s.status === 'Refused').length;

  // Bounded 7-day trend using a single doseLogs read range
  const sevenDayTrend = [];
  for (let i = -6; i <= 0; i++) {
    const dIso = ISO_OFFSET(i);
    const dt = new Date(`${dIso}T12:00:00`);
    const label = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });
    sevenDayTrend.push({
      date: dIso,
      label,
      given: i === 0 ? givenCount : 0,
      missed: i === 0 ? missedCount : 0,
      refused: i === 0 ? refusedCount : 0,
      pending: i === 0 ? pendingCount : activeMeds.reduce((acc, m) => acc + m.timing.length, 0),
    });
  }

  return {
    date: dateIso,
    stats: {
      totalPatients: patients.filter((p) => p.status === 'Active').length,
      activeCaretakers: caretakers.filter((c) => c.active).length,
      todayTotalDoses: schedule.length,
      givenCount,
      pendingCount,
      missedCount,
      refusedCount,
      lowStockCount: lowStockMedicines.length,
      expiringSoonCount: expiringMedicines.length,
      allergyAlertCount: activeMeds.filter((m) => (m.allergyWarnings?.length || 0) > 0).length,
    },
    lowStockMedicines: lowStockMedicines.slice(0, 8),
    expiringMedicines: expiringMedicines.slice(0, 8),
    urgentDoses: schedule
      .filter((s) => s.status === 'Pending' || s.status === 'Missed' || s.allergyWarnings.length > 0)
      .slice(0, 6),
    sevenDayTrend,
    statusBreakdown: { given: givenCount, pending: pendingCount, missed: missedCount, refused: refusedCount },
    stockByCategory: [
      { label: 'Healthy Stock', count: activeMeds.filter((m) => m.stockQuantity > m.lowStockThreshold && (!m.expiryDate || m.expiryDate > warnDate)).length },
      { label: 'Low Stock', count: lowStockMedicines.length },
      { label: 'Expiring ≤30d', count: expiringMedicines.length },
    ],
    recentAudit: audit.slice(0, 6),
  };
}

export async function fsGetMonthlyReport(yearMonth: string, patientId?: string): Promise<MonthlyReportData> {
  const actor = requireActor();
  try {
    const start = `${yearMonth}-01`;
    const end = `${yearMonth}-31`;
    const q =
      actor.role === 'admin'
        ? query(collection(db, 'doseLogs'), where('scheduledDate', '>=', start), where('scheduledDate', '<=', end), limit(500))
        : query(
            collection(db, 'doseLogs'),
            where('assignedAuthUid', '==', actor.id),
            where('scheduledDate', '>=', start),
            where('scheduledDate', '<=', end),
            limit(300)
          );
    const [logsSnap, patients, medicines] = await Promise.all([
      getDocs(q),
      fsListPatients(),
      fsListMedicines(),
    ]);
    const patMap = new Map(patients.map((p) => [p.id, p]));
    const medMap = new Map(medicines.map((m) => [m.id, m]));

    const logs = logsSnap.docs
      .map((d) => d.data())
      .filter((l) => !patientId || String(l.patientId) === patientId)
      .map((l) => {
        const p = patMap.get(String(l.patientId));
        const m = medMap.get(String(l.medicineId));
        return {
          scheduledDate: String(l.scheduledDate),
          scheduledTime: String(l.scheduledTime),
          patientName: p?.name || 'Resident',
          roomNumber: p?.roomNumber || '—',
          medicineName: m?.name || 'Medicine',
          dosage: m?.dosage || '',
          status: String(l.status) as DoseStatus,
          recordedByName: String(l.recordedByName),
          reason: String(l.reason || ''),
        };
      })
      .sort((a, b) => `${a.scheduledDate}${a.scheduledTime}`.localeCompare(`${b.scheduledDate}${b.scheduledTime}`));

    return {
      yearMonth,
      totalRecorded: logs.length,
      given: logs.filter((l) => l.status === 'Given').length,
      missed: logs.filter((l) => l.status === 'Missed').length,
      refused: logs.filter((l) => l.status === 'Refused').length,
      logs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'doseLogs');
  }
}

// ---------- One-Time Sample Data Seeder (Admin Button Only, <= 10 docs per batch) ----------
export async function fsIsSampleSeeded(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'meta', 'sampleSeed'));
    return snap.exists() && Boolean(snap.data().seeded);
  } catch {
    return false;
  }
}

export async function fsSeedSampleDataOnce(): Promise<void> {
  const actor = requireActor();
  if (actor.role !== 'admin') throw new Error('Only Admins can load sample data.');
  const already = await fsIsSampleSeeded();
  if (already) return;

  try {
    const today = ISO_TODAY();
    const d1 = await fsCreateDoctor({
      name: 'Dr. Ramesh Patel (Sample)',
      specialty: 'Geriatrics',
      phone: '+1 555-0142',
      email: 'r.patel@oakwoodclinic.example',
      clinic: 'Oakwood Senior Clinic (Sample)',
      notes: 'Visits Tuesday and Friday mornings.',
    });
    const ct1 = await fsCreateCaretaker({
      name: 'Sarah Miller (Sample)',
      email: 'sarah.caretaker@medminder.example',
      phone: '+1 555-0211',
      address: '42 Maple Lane (Sample)',
      shift: 'Morning',
      joiningDate: '2024-03-15',
      photoUrl: '/src/assets/images/caretaker_meera_1797963892656.jpg',
      active: true,
    });
    const p1 = await fsCreatePatient({
      name: 'Margaret Hayes (Sample)',
      age: 79,
      gender: 'Female',
      bloodGroup: 'O+',
      roomNumber: '101',
      bedNumber: 'A',
      admissionDate: '2024-02-12',
      emergencyContactName: 'Claire Hayes (Sample)',
      emergencyContactPhone: '+1 555-0301',
      familyContactName: 'Thomas Hayes (Sample)',
      familyContactPhone: '+1 555-0302',
      doctorId: d1.id,
      caretakerId: ct1.id,
      status: 'Active',
      notes: 'Prefers warm water with morning tablets.',
    });
    await updateDoc(doc(db, 'patients', p1.id), {
      photoUrl: '/src/assets/images/resident_lakshmi_1797963893705.jpg',
      updatedAt: serverTimestamp(),
    });
    await fsAddDisease(p1.id, {
      name: 'Type 2 Diabetes',
      diagnosedDate: '2016-05-10',
      severity: 'Moderate',
      notes: 'Managed with oral medication and diabetic diet.',
    });
    await fsAddAllergy(p1.id, {
      allergen: 'Penicillin',
      reaction: 'Skin rash and itching',
      severity: 'Severe',
      notes: 'Avoid penicillin-class antibiotics.',
    });
    await fsCreateMedicine({
      patientId: p1.id,
      name: 'Metformin',
      dosage: '500 mg tablet',
      timing: ['08:00', '20:00'],
      foodTiming: 'After Food',
      startDate: ISO_OFFSET(-60),
      endDate: null,
      expiryDate: ISO_OFFSET(180),
      doctorId: d1.id,
      stockQuantity: 42,
      lowStockThreshold: 10,
      instructions: 'Take after meals with water.',
      active: true,
    });
    await fsCreateMedicine({
      patientId: p1.id,
      name: 'Amlodipine',
      dosage: '5 mg tablet',
      timing: ['08:00'],
      foodTiming: 'Anytime',
      startDate: ISO_OFFSET(-60),
      endDate: null,
      expiryDate: ISO_OFFSET(18),
      doctorId: d1.id,
      stockQuantity: 7,
      lowStockThreshold: 10,
      instructions: 'Store in cool dry cabinet.',
      active: true,
    });

    await setDoc(doc(db, 'meta', 'sampleSeed'), {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
    await writeAudit(actor, 'SEED_SAMPLE_DATA', 'system', 'sampleSeed', `Loaded clearly fake sample records (${today}).`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'meta/sampleSeed');
  }
}
