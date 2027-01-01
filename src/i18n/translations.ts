import type {
  CategoryOption,
  GenderOption,
  ReportStatus,
  TeacherTypeOption,
} from '../types/portal';

export type Language = 'hi' | 'en';

export const GENDER_LABELS: Record<Language, Record<GenderOption, string>> = {
  hi: {
    Male: 'पुरुष (Male)',
    Female: 'महिला (Female)',
    Other: 'अन्य (Other)',
    "Don't wish to specify": 'बताना नहीं चाहते',
  },
  en: {
    Male: 'Male',
    Female: 'Female',
    Other: 'Other',
    "Don't wish to specify": "Don't wish to specify",
  },
};

export const CATEGORY_LABELS: Record<Language, Record<CategoryOption, string>> = {
  hi: {
    GEN: 'सामान्य (GEN)',
    SC: 'अनुसूचित जाति (SC)',
    ST: 'अनुसूचित जनजाति (ST)',
    OBC: 'पिछड़ा वर्ग (OBC)',
    EBC: 'अत्यंत पिछड़ा वर्ग (EBC)',
  },
  en: {
    GEN: 'GEN',
    SC: 'SC',
    ST: 'ST',
    OBC: 'OBC',
    EBC: 'EBC',
  },
};

export const TEACHER_TYPE_LABELS: Record<Language, Record<TeacherTypeOption, string>> = {
  hi: {
    'TRE-1': 'TRE-1 (विद्यालय अध्यापक)',
    'TRE-2': 'TRE-2 (विद्यालय अध्यापक)',
    'TRE-3': 'TRE-3 (विद्यालय अध्यापक)',
    'Exclusive-1': 'विशिष्ट शिक्षक-1 (Exclusive-1)',
    'Exclusive-2': 'विशिष्ट शिक्षक-2 (Exclusive-2)',
    'Exclusive-3': 'विशिष्ट शिक्षक-3 (Exclusive-3)',
    Niyojit: 'नियोजित शिक्षक (Niyojit)',
    Other: 'अन्य (Other)',
  },
  en: {
    'TRE-1': 'TRE-1',
    'TRE-2': 'TRE-2',
    'TRE-3': 'TRE-3',
    'Exclusive-1': 'Exclusive-1',
    'Exclusive-2': 'Exclusive-2',
    'Exclusive-3': 'Exclusive-3',
    Niyojit: 'Niyojit',
    Other: 'Other',
  },
};

export const STATUS_LABELS: Record<Language, Record<ReportStatus, string>> = {
  hi: {
    Pending: 'लंबित (Pending)',
    'Under Review': 'समीक्षाधीन (Under Review)',
    Resolved: 'निराकृत (Resolved)',
    Rejected: 'अस्वीकृत (Rejected)',
  },
  en: {
    Pending: 'Pending',
    'Under Review': 'Under Review',
    Resolved: 'Resolved',
    Rejected: 'Rejected',
  },
};

export const UI_TEXT = {
  hi: {
    district: 'पटना जिला',
    portalTitle: 'iGOT समस्या रिपोर्टिंग पोर्टल- शिक्षक एवं कर्मी',
    department: 'शिक्षा विभाग, बिहार',
    navReport: 'समस्या दर्ज करें',
    navTrack: 'स्थिति देखें',
    navAdmin: 'एडमिन लॉगिन',
    footerPublic: 'समस्या रिपोर्ट फ़ॉर्म',
    footerTrack: 'रिपोर्ट स्थिति देखें',
    footerAdmin: 'एडमिन लॉगिन',
    eligibilityPending: 'आगे बढ़ने के लिए कृपया पात्रता सूचना में अपनी पुष्टि दें।',
  },
  en: {
    district: 'Patna District',
    portalTitle: 'Teacher & Staff Issue Reporting Portal',
    department: 'Education Department, Bihar',
    navReport: 'Report Issue',
    navTrack: 'Track Status',
    navAdmin: 'Admin Login',
    footerPublic: 'Reporting Form',
    footerTrack: 'Track Status',
    footerAdmin: 'Admin Login',
    eligibilityPending: 'Please confirm your eligibility in the notice dialog to proceed.',
  },
} as const;
