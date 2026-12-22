import { getDateOffsetIso, getTodayIso } from '../config.ts';
import { repository } from './repository.ts';
import type { AuthUser, DoseStatus } from './types.ts';

/**
 * Seeds clearly fake sample records for MedMinder so staff can explore every module immediately.
 * Never embeds hardcoded production passwords: passwords are provided either by the
 * one-time First-Run Setup screen or via optional .env variables.
 */
export function seedSampleData(options: {
  adminActor: AuthUser;
  sampleCaretakerPassword?: string;
}): void {
  const { adminActor, sampleCaretakerPassword } = options;

  // Avoid duplicate seeding if residents already exist
  if (repository.listPatients(adminActor).length > 0) {
    return;
  }

  const today = getTodayIso();

  // 1. Sample Doctors (records only — doctors do not log in)
  const drPatel = repository.createDoctor(adminActor, {
    name: 'Dr. Ramesh Patel (Sample)',
    specialty: 'Internal Medicine & Geriatrics',
    phone: '+1 555-0142',
    email: 'r.patel@oakwoodclinic.example',
    clinic: 'Oakwood Senior Health Clinic (Sample)',
    notes: 'Visits residents every Tuesday and Friday morning.',
  });

  const drLin = repository.createDoctor(adminActor, {
    name: 'Dr. Hannah Lin (Sample)',
    specialty: 'Cardiology',
    phone: '+1 555-0188',
    email: 'h.lin@harborheart.example',
    clinic: 'Harbor Heart Associates (Sample)',
    notes: 'Primary cardiology consultant for cardiac care residents.',
  });

  const drMorris = repository.createDoctor(adminActor, {
    name: 'Dr. Samuel Morris (Sample)',
    specialty: 'Endocrinology',
    phone: '+1 555-0165',
    email: 's.morris@meadowhealth.example',
    clinic: 'Meadow Health Partners (Sample)',
    notes: 'Diabetes and thyroid follow-ups on the first Monday monthly.',
  });

  // 2. Sample Caretakers (with generated local portraits for Sarah and David)
  const ctSarah = repository.createCaretaker(adminActor, {
    name: 'Sarah Miller (Sample)',
    email: 'sarah.caretaker@medminder.example',
    phone: '+1 555-0211',
    address: '42 Maple Lane, Brookside (Sample)',
    shift: 'Morning',
    joiningDate: '2024-03-15',
    photoUrl: '/src/assets/images/caretaker_meera_1797963892656.jpg',
    active: true,
    password: sampleCaretakerPassword && sampleCaretakerPassword.length >= 8 ? sampleCaretakerPassword : undefined,
  });

  const ctDavid = repository.createCaretaker(adminActor, {
    name: 'David Okafor (Sample)',
    email: 'david.caretaker@medminder.example',
    phone: '+1 555-0224',
    address: '118 Cedar Street, Brookside (Sample)',
    shift: 'Evening',
    joiningDate: '2024-08-01',
    photoUrl: '/src/assets/images/caretaker_arjun_1797963893570.jpg',
    active: true,
    password: sampleCaretakerPassword && sampleCaretakerPassword.length >= 8 ? sampleCaretakerPassword : undefined,
  });

  const ctPriya = repository.createCaretaker(adminActor, {
    name: 'Priya Nair (Sample)',
    email: 'priya.caretaker@medminder.example',
    phone: '+1 555-0239',
    address: '76 Birch Avenue, Brookside (Sample)',
    shift: 'Night',
    joiningDate: '2025-01-10',
    photoUrl: null,
    active: true,
  });

  // 3. Sample Residents (clearly fake)
  const pMargaret = repository.createPatient(adminActor, {
    name: 'Margaret Hayes (Sample)',
    age: 79,
    gender: 'Female',
    bloodGroup: 'O+',
    roomNumber: '101',
    bedNumber: 'A',
    admissionDate: '2024-02-12',
    emergencyContactName: 'Claire Hayes (Daughter, Sample)',
    emergencyContactPhone: '+1 555-0301',
    familyContactName: 'Thomas Hayes (Son, Sample)',
    familyContactPhone: '+1 555-0302',
    doctorId: drPatel.id,
    caretakerId: ctSarah.id,
    status: 'Active',
    notes: 'Prefers warm water with morning tablets. Uses reading glasses.',
  });
  repository.updatePatientPhoto(adminActor, pMargaret.id, '/src/assets/images/resident_lakshmi_1797963893705.jpg');

  const pWalter = repository.createPatient(adminActor, {
    name: 'Walter Brooks (Sample)',
    age: 83,
    gender: 'Male',
    bloodGroup: 'A+',
    roomNumber: '102',
    bedNumber: 'B',
    admissionDate: '2023-11-05',
    emergencyContactName: 'Daniel Brooks (Son, Sample)',
    emergencyContactPhone: '+1 555-0311',
    familyContactName: 'Martha Brooks (Sister, Sample)',
    familyContactPhone: '+1 555-0312',
    doctorId: drLin.id,
    caretakerId: ctSarah.id,
    status: 'Active',
    notes: 'Check blood pressure before evening dose as instructed by Dr. Lin.',
  });
  repository.updatePatientPhoto(adminActor, pWalter.id, '/src/assets/images/resident_walter_1797963894126.jpg');

  const pEvelyn = repository.createPatient(adminActor, {
    name: 'Evelyn Rao (Sample)',
    age: 76,
    gender: 'Female',
    bloodGroup: 'B+',
    roomNumber: '104',
    bedNumber: 'A',
    admissionDate: '2025-04-18',
    emergencyContactName: 'Rohan Rao (Son, Sample)',
    emergencyContactPhone: '+1 555-0321',
    familyContactName: 'Anita Rao (Daughter-in-law, Sample)',
    familyContactPhone: '+1 555-0322',
    doctorId: drMorris.id,
    caretakerId: ctDavid.id,
    status: 'Active',
    notes: 'Low-sugar meal plan. Morning walk at 07:15.',
  });

  const pArthur = repository.createPatient(adminActor, {
    name: 'Arthur Gomez (Sample)',
    age: 85,
    gender: 'Male',
    bloodGroup: 'AB+',
    roomNumber: '105',
    bedNumber: 'A',
    admissionDate: '2024-09-22',
    emergencyContactName: 'Elena Gomez (Daughter, Sample)',
    emergencyContactPhone: '+1 555-0331',
    familyContactName: 'Luis Gomez (Brother, Sample)',
    familyContactPhone: '+1 555-0332',
    doctorId: drLin.id,
    caretakerId: ctDavid.id,
    status: 'Active',
    notes: 'Mild hearing difficulty — speak clearly during medication rounds.',
  });

  const pGrace = repository.createPatient(adminActor, {
    name: 'Grace Kim (Sample)',
    age: 74,
    gender: 'Female',
    bloodGroup: 'O-',
    roomNumber: '106',
    bedNumber: 'B',
    admissionDate: '2025-06-03',
    emergencyContactName: 'Min-Jae Kim (Son, Sample)',
    emergencyContactPhone: '+1 555-0341',
    familyContactName: 'Soo-Jin Kim (Daughter, Sample)',
    familyContactPhone: '+1 555-0342',
    doctorId: drPatel.id,
    caretakerId: ctPriya.id,
    status: 'Active',
    notes: 'Assist with night-time eye drops.',
  });

  // 4. Existing Diseases
  repository.addDisease(adminActor, pMargaret.id, {
    name: 'Type 2 Diabetes',
    diagnosedDate: '2016-05-10',
    severity: 'Moderate',
    notes: 'Managed with oral medication and diabetic diet.',
  });
  repository.addDisease(adminActor, pMargaret.id, {
    name: 'Hypertension',
    diagnosedDate: '2018-09-20',
    severity: 'Moderate',
    notes: 'Weekly BP reading recorded every Monday.',
  });

  repository.addDisease(adminActor, pWalter.id, {
    name: 'Coronary Heart Disease',
    diagnosedDate: '2015-03-14',
    severity: 'Severe',
    notes: 'Cardiology checkup every 3 months with Dr. Lin.',
  });
  repository.addDisease(adminActor, pWalter.id, {
    name: 'Osteoarthritis',
    diagnosedDate: '2019-11-02',
    severity: 'Mild',
    notes: 'Morning stiffness in knees; gentle physiotherapy twice weekly.',
  });

  repository.addDisease(adminActor, pEvelyn.id, {
    name: 'Type 2 Diabetes',
    diagnosedDate: '2017-07-08',
    severity: 'Moderate',
    notes: 'Fasting glucose logged every Wednesday.',
  });
  repository.addDisease(adminActor, pEvelyn.id, {
    name: 'Hypothyroidism',
    diagnosedDate: '2020-02-19',
    severity: 'Mild',
    notes: 'Thyroid panel reviewed every 6 months.',
  });

  repository.addDisease(adminActor, pArthur.id, {
    name: 'Atrial Fibrillation',
    diagnosedDate: '2019-06-11',
    severity: 'Severe',
    notes: 'Watch closely for dizziness or missed doses.',
  });
  repository.addDisease(adminActor, pArthur.id, {
    name: 'Hypertension',
    diagnosedDate: '2014-01-25',
    severity: 'Moderate',
    notes: 'Low-sodium meal plan.',
  });

  repository.addDisease(adminActor, pGrace.id, {
    name: 'Glaucoma',
    diagnosedDate: '2021-08-30',
    severity: 'Moderate',
    notes: 'Evening eye drops required strictly on schedule.',
  });

  // 5. Allergies
  repository.addAllergy(adminActor, pMargaret.id, {
    allergen: 'Penicillin',
    reaction: 'Widespread skin rash and itching',
    severity: 'Severe',
    notes: 'Avoid penicillin-class antibiotics.',
  });
  repository.addAllergy(adminActor, pWalter.id, {
    allergen: 'Aspirin',
    reaction: 'Stomach irritation and mild wheezing',
    severity: 'Moderate',
    notes: 'Flagged by cardiology clinic.',
  });
  repository.addAllergy(adminActor, pEvelyn.id, {
    allergen: 'Sulfa',
    reaction: 'Hives and fever',
    severity: 'Severe',
    notes: 'Reported in 2019 discharge summary.',
  });
  repository.addAllergy(adminActor, pArthur.id, {
    allergen: 'Ibuprofen',
    reaction: 'Elevated blood pressure and nausea',
    severity: 'Moderate',
    notes: 'Use only physician-approved alternatives.',
  });

  // 6. Medicines (including low stock, expiring soon, and one allergy-warning showcase for safety testing!)
  const m1 = repository.createMedicine(adminActor, {
    patientId: pMargaret.id,
    name: 'Metformin',
    dosage: '500 mg tablet',
    timing: ['08:00', '20:00'],
    foodTiming: 'After Food',
    startDate: getDateOffsetIso(-90),
    endDate: null,
    expiryDate: getDateOffsetIso(180),
    doctorId: drPatel.id,
    stockQuantity: 42,
    lowStockThreshold: 10,
    instructions: 'Swallow whole with a full glass of water.',
    active: true,
  });

  const m2 = repository.createMedicine(adminActor, {
    patientId: pMargaret.id,
    name: 'Amlodipine',
    dosage: '5 mg tablet',
    timing: ['08:00'],
    foodTiming: 'Anytime',
    startDate: getDateOffsetIso(-60),
    endDate: null,
    expiryDate: getDateOffsetIso(18), // expiring soon!
    doctorId: drPatel.id,
    stockQuantity: 7, // low stock!
    lowStockThreshold: 10,
    instructions: 'Store in cool dry cabinet.',
    active: true,
  });

  const m3 = repository.createMedicine(adminActor, {
    patientId: pWalter.id,
    name: 'Atorvastatin',
    dosage: '20 mg tablet',
    timing: ['20:00'],
    foodTiming: 'After Food',
    startDate: getDateOffsetIso(-120),
    endDate: null,
    expiryDate: getDateOffsetIso(240),
    doctorId: drLin.id,
    stockQuantity: 28,
    lowStockThreshold: 8,
    instructions: 'Evening dose after dinner.',
    active: true,
  });

  const m4 = repository.createMedicine(adminActor, {
    patientId: pWalter.id,
    name: 'Clopidogrel',
    dosage: '75 mg tablet',
    timing: ['08:00'],
    foodTiming: 'After Food',
    startDate: getDateOffsetIso(-120),
    endDate: null,
    expiryDate: getDateOffsetIso(12), // expiring soon!
    doctorId: drLin.id,
    stockQuantity: 6, // low stock!
    lowStockThreshold: 10,
    instructions: 'Do not skip without doctor instruction.',
    active: true,
  });

  const m5 = repository.createMedicine(adminActor, {
    patientId: pEvelyn.id,
    name: 'Levothyroxine',
    dosage: '50 mcg tablet',
    timing: ['07:30'],
    foodTiming: 'Before Food',
    startDate: getDateOffsetIso(-100),
    endDate: null,
    expiryDate: getDateOffsetIso(150),
    doctorId: drMorris.id,
    stockQuantity: 35,
    lowStockThreshold: 10,
    instructions: 'Give 30 minutes before breakfast.',
    active: true,
  });

  const m6 = repository.createMedicine(adminActor, {
    patientId: pEvelyn.id,
    name: 'Glimepiride',
    dosage: '2 mg tablet',
    timing: ['08:00', '19:30'],
    foodTiming: 'With Food',
    startDate: getDateOffsetIso(-80),
    endDate: null,
    expiryDate: getDateOffsetIso(25), // expiring soon!
    doctorId: drMorris.id,
    stockQuantity: 8, // low stock!
    lowStockThreshold: 12,
    instructions: 'Ensure meal is served immediately with tablet.',
    active: true,
  });

  const m7 = repository.createMedicine(adminActor, {
    patientId: pArthur.id,
    name: 'Metoprolol',
    dosage: '25 mg tablet',
    timing: ['08:00', '20:00'],
    foodTiming: 'After Food',
    startDate: getDateOffsetIso(-110),
    endDate: null,
    expiryDate: getDateOffsetIso(195),
    doctorId: drLin.id,
    stockQuantity: 30,
    lowStockThreshold: 10,
    instructions: 'Record pulse before giving evening dose.',
    active: true,
  });

  const m8 = repository.createMedicine(adminActor, {
    patientId: pGrace.id,
    name: 'Latanoprost Eye Drops',
    dosage: '1 drop each eye',
    timing: ['21:00'],
    foodTiming: 'Anytime',
    startDate: getDateOffsetIso(-45),
    endDate: getDateOffsetIso(60),
    expiryDate: getDateOffsetIso(90),
    doctorId: drPatel.id,
    stockQuantity: 14,
    lowStockThreshold: 5,
    instructions: 'Wash hands before administering drops.',
    active: true,
  });

  // 7. Historical dose logs (past 6 days + partial today so dashboard charts look meaningful)
  const medsAndSlots: Array<{ medId: string; time: string }> = [
    { medId: m1.id, time: '08:00' },
    { medId: m1.id, time: '20:00' },
    { medId: m2.id, time: '08:00' },
    { medId: m3.id, time: '20:00' },
    { medId: m4.id, time: '08:00' },
    { medId: m5.id, time: '07:30' },
    { medId: m6.id, time: '08:00' },
    { medId: m6.id, time: '19:30' },
    { medId: m7.id, time: '08:00' },
    { medId: m7.id, time: '20:00' },
    { medId: m8.id, time: '21:00' },
  ];

  for (let offset = -6; offset <= -1; offset++) {
    const dayIso = getDateOffsetIso(offset);
    medsAndSlots.forEach((slot, idx) => {
      let status: DoseStatus = 'Given';
      let reason = '';
      if ((offset === -4 && idx === 3) || (offset === -2 && idx === 7)) {
        status = 'Missed';
        reason = 'Resident was resting during family visit.';
      } else if (offset === -1 && idx === 6) {
        status = 'Refused';
        reason = 'Resident reported mild nausea after tea.';
      }
      repository.recordDose(adminActor, {
        medicineId: slot.medId,
        scheduledDate: dayIso,
        scheduledTime: slot.time,
        status,
        reason,
      });
    });
  }

  // Partial logs for today so there are Given, Pending, and Missed items visible on Dashboard & Schedule
  repository.recordDose(adminActor, {
    medicineId: m5.id,
    scheduledDate: today,
    scheduledTime: '07:30',
    status: 'Given',
  });
  repository.recordDose(adminActor, {
    medicineId: m1.id,
    scheduledDate: today,
    scheduledTime: '08:00',
    status: 'Given',
  });
  repository.recordDose(adminActor, {
    medicineId: m2.id,
    scheduledDate: today,
    scheduledTime: '08:00',
    status: 'Given',
  });
  repository.recordDose(adminActor, {
    medicineId: m6.id,
    scheduledDate: today,
    scheduledTime: '08:00',
    status: 'Missed',
    reason: 'Resident was at morning clinic checkup.',
  });

  repository.logAudit(
    adminActor,
    'SEED_SAMPLE_DATA',
    'system',
    'sample-seed',
    'Loaded clearly marked sample residents, doctors, caretakers, medicines, and dose logs.'
  );
}
