import { isSupabaseConfigured, supabase } from "../lib/supabase";

export interface StudentVerificationRequest {
  schoolName: string;
  matricNumber: string;
  dateOfBirth: string;
}

export interface StudentRecord {
  fullName: string;
  matricNumber: string;
  department: string | null;
  faculty: string | null;
  level: string | null;
}

export type StudentVerificationResult =
  | { status: "not_configured" }
  | { status: "not_found" }
  | { status: "verified"; student: StudentRecord };

export interface StudentVerificationService {
  verifyStudent(
    request: StudentVerificationRequest,
  ): Promise<StudentVerificationResult>;
}

export const studentService: StudentVerificationService = {
  async verifyStudent(request) {
    if (
      !request.schoolName.trim() ||
      !request.matricNumber.trim() ||
      !request.dateOfBirth
    ) {
      throw new Error("School, matric number, and date of birth are required.");
    }

    if (!supabase || !isSupabaseConfigured) {
      return { status: "not_configured" };
    }

    const { data, error } = await supabase.rpc("verify_student_record", {
      p_school_name: request.schoolName,
      p_matric_number: request.matricNumber,
      p_date_of_birth: request.dateOfBirth,
    });

    if (error) {
      if (error.code === "PGRST202" || error.message.includes("schema cache")) {
        return { status: "not_configured" };
      }
      throw error;
    }

    const match = Array.isArray(data) ? data[0] : null;
    if (!match) {
      return { status: "not_found" };
    }

    return {
      status: "verified",
      student: {
        fullName: match.full_name,
        matricNumber: match.matric_number,
        department: match.department,
        faculty: match.faculty,
        level: match.level,
      },
    };
  },
};
