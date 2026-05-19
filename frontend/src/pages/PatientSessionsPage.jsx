import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { fetchPatientSessions } from '../services/api';

const PatientSessionsPage = () => {
  const { patientId } = useParams();
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await fetchPatientSessions(patientId);
        setSessions(data);
      } catch (err) {
        setError('Unable to load patient sessions');
      }
    };
    load();
  }, [patientId]);

  return (
    <div className="page-container">
      <header className="page-header">
        <h1>Patient Sessions</h1>
        <Link to="/history" className="button button-secondary">Back to History</Link>
      </header>
      {error && <p className="error-message">{error}</p>}
      <div className="cards-grid">
        {sessions.map((session) => (
          <div className="card" key={session._id}>
            <h3>{session.patientName}</h3>
            <p>{new Date(session.dateTime).toLocaleString()}</p>
            <p>Status: {session.sessionStatus}</p>
            <Link to={`/session/${session._id}`} className="button button-secondary">View Session</Link>
          </div>
        ))}
        {!sessions.length && <p>No sessions found for this patient.</p>}
      </div>
    </div>
  );
};

export default PatientSessionsPage;
