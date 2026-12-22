export type UserRole = 'admin' | 'caretaker';
export type ShiftType = 'Morning' | 'Evening' | 'Night' | 'Rotating';
export type SeverityLevel = 'Mild' | 'Moderate' | 'Severe';
export type FoodTiming = 'Before Food' | 'After Food' | 'With Food' | 'Anytime';
export type DoseStatus = 'Given' | 'Missed' | 'Refused';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  caretakerId: string | null;
  active: boolean;
  photoUrl: string | null;
}

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  phone: string;
  email: string;
  clinic: string;
  notes: string;
  createdAt: string;
}

export interface Caretaker {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  shift: ShiftType;
  joiningDate: string;
  photoUrl: string | null;
  active: boolean;
  assignedPatientCount?: number;
  assignedPatientNames?: string[];
  hasLogin?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PatientAllergy {
  id: string;
  patientId: string;
  allergen: string;
  reaction: string;
  severity: SeverityLevel;
  notes: string;
  createdAt: string;
}

export interface PatientDisease {
  id: string;
  patientId: string;
  name: string;
  diagnosedDate: string;
  severity: SeverityLevel;
  notes: string;
  reportFileKey: string | null;
  reportFileName: string | null;
  reportMimeType: string | null;
  createdAt: string;
}

export interface AllergyWarning {
  allergyId: string;
  allergen: string;
  severity: SeverityLevel;
  reaction: string;
  reason: string;
}

export interface Patient {
  id: string;
  name: string;
  age: number;
  gender: 'Female' | 'Male' | 'Other';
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
  doctorName?: string | null;
  caretakerName?: string | null;
  photoUrl: string | null;
  status: 'Active' | 'Discharged';
  notes: string;
  allergies?: PatientAllergy[];
  diseases?: PatientDisease[];
  createdAt: string;
  updatedAt: string;
}

export interface Medicine {
  id: string;
  patientId: string;
  patientName?: string;
  roomNumber?: string;
  bedNumber?: string;
  name: string;
  dosage: string;
  timing: string[];
  foodTiming: FoodTiming;
  startDate: string;
  endDate: string | null;
  expiryDate: string | null;
  doctorId: string | null;
  doctorName?: string | null;
  stockQuantity: number;
  lowStockThreshold: number;
  instructions: string;
  active: boolean;
  allergyWarnings?: AllergyWarning[];
  createdAt: string;
  updatedAt: string;
}

export interface DoseLog {
  id: string;
  patientId: string;
  medicineId: string;
  scheduledDate: string;
  scheduledTime: string;
  status: DoseStatus;
  recordedAt: string;
  recordedByUserId: string;
  recordedByName: string;
  reason: string;
  allergyOverrideNote: string;
}

export interface ScheduledDoseItem {
  key: string;
  patientId: string;
  patientName: string;
  patientPhotoUrl: string | null;
  roomNumber: string;
  bedNumber: string;
  caretakerId: string | null;
  caretakerName: string | null;
  medicineId: string;
  medicineName: string;
  dosage: string;
  foodTiming: FoodTiming;
  instructions: string;
  stockQuantity: number;
  lowStockThreshold: number;
  expiryDate: string | null;
  scheduledDate: string;
  scheduledTime: string;
  status: 'Pending' | DoseStatus;
  doseLog: DoseLog | null;
  allergies: PatientAllergy[];
  diseases: Array<{ id: string; name: string; severity: SeverityLevel }>;
  allergyWarnings: AllergyWarning[];
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface DashboardSummary {
  date: string;
  stats: {
    totalPatients: number;
    activeCaretakers: number;
    todayTotalDoses: number;
    givenCount: number;
    pendingCount: number;
    missedCount: number;
    refusedCount: number;
    lowStockCount: number;
    expiringSoonCount: number;
    allergyAlertCount: number;
  };
  lowStockMedicines: Medicine[];
  expiringMedicines: Medicine[];
  urgentDoses: ScheduledDoseItem[];
  sevenDayTrend: Array<{
    date: string;
    label: string;
    given: number;
    missed: number;
    refused: number;
    pending: number;
  }>;
  statusBreakdown: {
    given: number;
    pending: number;
    missed: number;
    refused: number;
  };
  stockByCategory: Array<{ label: string; count: number }>;
  recentAudit: AuditLog[];
}

export interface PatientFullProfile {
  patient: Patient;
  doctor: Doctor | null;
  caretaker: Caretaker | null;
  diseases: PatientDisease[];
  allergies: PatientAllergy[];
  medicines: Medicine[];
  recentDoseLogs: Array<DoseLog & { medicineName: string; dosage: string }>;
}

export interface MonthlyReportData {
  yearMonth: string;
  totalRecorded: number;
  given: number;
  missed: number;
  refused: number;
  logs: Array<{
    scheduledDate: string;
    scheduledTime: string;
    patientName: string;
    roomNumber: string;
    medicineName: string;
    dosage: string;
    status: DoseStatus;
    recordedByName: string;
    reason: string;
  }>;
}

export type AppPage =
  | 'dashboard'
  | 'schedule'
  | 'patients'
  | 'patient-profile'
  | 'medicines'
  | 'caretakers'
  | 'doctors'
  | 'reports'
  | 'audit';
