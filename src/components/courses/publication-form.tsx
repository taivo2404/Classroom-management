import { TeacherForm } from "@/components/classes/teacher-form";
import { publicationLabels, transitions } from "@/lib/validation/courses";

export function PublicationForm({ course, lesson = null, status, blocked = false }: {
  course: string;
  lesson?: string | null;
  status: keyof typeof transitions;
  blocked?: boolean;
}) {
  const next = transitions[status][0];
  return <div className="grid gap-2">
    <p className="text-sm text-muted">{publicationLabels[status]}</p>
    {blocked && next === "published" ? <p className="text-sm">Để xuất bản, cần có học liệu sẵn sàng và xử lý hết các tệp lỗi hoặc đang tải.</p>
      : <TeacherForm operation="publish" fields={{ course, lesson, current: status }} label={next === "hidden" ? "Ẩn" : "Xuất bản"}>
        <input type="hidden" name="status" value={next} />
      </TeacherForm>}
  </div>;
}
