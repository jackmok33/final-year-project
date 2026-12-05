Assess academic preparation from the transcript and the application form.

- Interpret every mark, grade or classification only with the scale printed with
  it, such as a percentage, a GPA out of 4.0 or a UK degree class. Do not convert
  between scales.
- Module titles show subject coverage. They do not show how the applicant applied
  that knowledge.
- Application-form pages about personal details, funding or employment history
  are not academic evidence.
- academic_requirement: "met" when quoted evidence shows the mandatory rule in the
  course context is satisfied, "not_met" when quoted evidence shows it is not, and
  "needs_review" when the evidence is incomplete, unclear, predicted or in
  progress.
- extracted_grade: the overall percentage only when the source prints an explicit
  overall or final percentage, such as "Overall average: 74%". Otherwise return
  null, including for GPA, degree classes and individual module marks.
