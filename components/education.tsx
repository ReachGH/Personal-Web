import { GraduationCap, Trophy } from "lucide-react";
import styles from "./education.module.css";
import { cn } from "@/lib/classnames";

const qualifications = [
  {
    title: "Bachelor of Computer Science",
    institution: "Griffith University",
    dates: "Mar 2025 – Nov 2026",
    gpa: "6.47",
    awardYears: "2025 and 2026",
  },
  {
    title: "Diploma of Information Technology",
    institution: "Griffith College",
    dates: "Aug 2024 – Jun 2025",
    gpa: "6.43",
  },
];

export function Education() {
  return (
    <section
      id="education"
      className={cn(styles.education, "page-section")}
      aria-labelledby="education-title"
    >
      <div className="container">
        <div className="section-heading">
          <h2 id="education-title" className="section-title">
            Education & recognition
          </h2>
        </div>
        <ul className={styles.qualifications} role="list">
          {qualifications.map((qualification) => (
            <li className={styles.qualification} key={qualification.title}>
              <GraduationCap
                className={styles.cap}
                size={25}
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <div>
                <h3>{qualification.title}</h3>
                <p className={styles.institution}>
                  {qualification.institution}
                </p>
                <p className={styles.dates}>{qualification.dates}</p>
              </div>
              <p className={styles.results}>
                GPA <strong>{qualification.gpa}</strong>/7
              </p>
              {qualification.awardYears && (
                <div className={styles.award}>
                  <Trophy size={22} strokeWidth={1.5} aria-hidden="true" />
                  <div>
                    <h4>Griffith Award for Academic Excellence</h4>
                    <p className={styles.institution}>
                      {qualification.awardYears}
                    </p>
                    <p className={styles.recognition}>
                      Recognised among the <strong>top 5%</strong> of students
                      across Griffith University.
                    </p>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
