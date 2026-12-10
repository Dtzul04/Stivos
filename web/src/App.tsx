import { useCallback, useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:8001";

type DanceClass = {
  id: number;
  name: string;
  instructor: string;
  start_time: string;
  capacity: number;
  spots_remaining: number;
};

type Student = {
  id: number;
  name: string;
  email: string;
};

type Booking = {
  id: number;
  student_id: number;
  class_id: number;
  status: "booked" | "waitlisted" | "cancelled";
  created_at: string;
};

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string };
    return body.detail ?? response.statusText;
  } catch {
    return response.statusText;
  }
}

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

type LoadState = "loading" | "ready" | "error";

export default function App() {
  const [classes, setClasses] = useState<DanceClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [studentId, setStudentId] = useState<number | "">("");
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [error, setError] = useState<string | null>(null);
  // Success text shown and announced to screen readers.
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [classResponse, studentResponse, bookingResponse] = await Promise.all([
      fetch(`${API}/classes`),
      fetch(`${API}/students`),
      fetch(`${API}/bookings`),
    ]);
    if (!classResponse.ok || !studentResponse.ok || !bookingResponse.ok) {
      throw new Error("We couldn't load the studio. Please try again.");
    }
    const [classRows, studentRows, bookingRows] = (await Promise.all([
      classResponse.json(),
      studentResponse.json(),
      bookingResponse.json(),
    ])) as [DanceClass[], Student[], Booking[]];
    setClasses(classRows);
    setStudents(studentRows);
    setBookings(bookingRows);
    setStudentId((current) => current || (studentRows[0]?.id ?? ""));
  }, []);

  const retryLoad = useCallback(async () => {
    setLoadState("loading");
    setError(null);
    try {
      await load();
      setLoadState("ready");
    } catch {
      setLoadState("error");
      setError("We couldn't load the studio. Please try again.");
    }
  }, [load]);

  useEffect(() => {
    load()
      .then(() => {
        setLoadState("ready");
      })
      .catch(() => {
        setLoadState("error");
        setError("We couldn't load the studio. Please try again.");
      });
  }, [load]);

  async function book(classId: number) {
    if (studentId === "") {
      return;
    }
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const response = await fetch(`${API}/bookings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: studentId, class_id: classId }),
      });
      if (!response.ok) {
        throw new Error(await readError(response));
      }
      // Tell the live region what happened so assistive tech can announce it.
      const booking = (await response.json()) as Booking;
      const classLabel = classes.find((c) => c.id === classId)?.name ?? "class";
      setStatus(`Booked ${classLabel}. Status: ${booking.status}.`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Booking failed.");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(bookingId: number) {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const response = await fetch(`${API}/bookings/${bookingId}/cancel`, { method: "POST" });
      if (!response.ok) {
        throw new Error(await readError(response));
      }
      // Same live-region update after a successful cancel.
      setStatus("Booking cancelled.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Cancel failed.");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  const studentName = new Map(students.map((student) => [student.id, student.name]));
  const className = new Map(classes.map((danceClass) => [danceClass.id, danceClass.name]));
  const openBookings = bookings.filter((booking) => booking.status !== "cancelled");

  return (
    <div className="shell">
      <header className="brand">
        <h1>Stivos</h1>
        <p>The next big thing, for the long term.</p>
      </header>

      {/* Live region: screen readers announce text changes here without moving focus. */}
      <div
        role={error ? "alert" : "status"}
        aria-live={error ? "assertive" : "polite"}
        aria-atomic="true"
        className={error ? "error" : status ? "status-msg" : undefined}
      >
        {error ?? status}
      </div>

      {loadState === "error" ? (
        <div className="retry-row">
          <button type="button" className="ghost" onClick={() => void retryLoad()}>
            Retry
          </button>
        </div>
      ) : null}

      <section
        className="panel"
        aria-labelledby="who-heading"
        aria-busy={loadState === "loading"}
      >
        <h2 id="who-heading">Who is booking</h2>
        <p className="panel-lead">Choose the student for the next Book click.</p>
        <label className="field">
          Student
          <select
            value={loadState === "ready" ? studentId : ""}
            disabled={loadState !== "ready" || students.length === 0}
            onChange={(event) => setStudentId(Number(event.target.value))}
          >
            {loadState === "loading" ? (
              <option value="">Loading students...</option>
            ) : loadState === "error" ? (
              <option value="">Students unavailable</option>
            ) : students.length === 0 ? (
              <option value="">No students available</option>
            ) : (
              students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))
            )}
          </select>
        </label>
      </section>

      <section
        className="panel"
        aria-labelledby="classes-heading"
        aria-busy={loadState === "loading"}
      >
        <h2 id="classes-heading">Classes</h2>
        <p className="panel-lead">Open spots fill first. A full class waitlists you.</p>
        {loadState === "loading" ? (
          <p className="empty">Loading classes...</p>
        ) : loadState === "error" ? (
          <p className="empty">Studio data is unavailable.</p>
        ) : classes.length === 0 ? (
          <p className="empty">No classes scheduled yet.</p>
        ) : (
          <ul className="list">
            {classes.map((danceClass, index) => (
              <li
                key={danceClass.id}
                className="row"
                style={{ animationDelay: `${0.04 * index}s` }}
              >
                <strong>{danceClass.name}</strong>
                <span className="meta">
                  {danceClass.instructor} · {formatWhen(danceClass.start_time)} ·{" "}
                  {danceClass.spots_remaining} of {danceClass.capacity} left
                </span>
                <button
                  type="button"
                  className="primary"
                  // Clearer name for screen readers than just "Book".
                  aria-label={`Book ${danceClass.name}`}
                  disabled={busy || loadState !== "ready" || studentId === ""}
                  onClick={() => book(danceClass.id)}
                >
                  Book
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        className="panel"
        aria-labelledby="bookings-heading"
        aria-busy={loadState === "loading"}
      >
        <h2 id="bookings-heading">Bookings</h2>
        <p className="panel-lead">Cancel a booked spot to promote the oldest waitlisted student.</p>
        {loadState === "loading" ? (
          <p className="empty">Loading bookings...</p>
        ) : loadState === "error" ? (
          <p className="empty">Studio data is unavailable.</p>
        ) : openBookings.length === 0 ? (
          <p className="empty">No bookings yet.</p>
        ) : (
          <ul className="list">
            {openBookings.map((booking, index) => (
              <li
                key={booking.id}
                className="row"
                style={{ animationDelay: `${0.04 * index}s` }}
              >
                <strong>{studentName.get(booking.student_id) ?? "Student"}</strong>
                <span className="meta">
                  {className.get(booking.class_id) ?? "Class"}
                  <span className={`status ${booking.status}`}>{booking.status}</span>
                </span>
                <button
                  type="button"
                  className="ghost"
                  // Includes student + class so "Cancel" is not ambiguous.
                  aria-label={`Cancel booking for ${studentName.get(booking.student_id) ?? "student"} in ${className.get(booking.class_id) ?? "class"}`}
                  disabled={busy}
                  onClick={() => cancel(booking.id)}
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
