import React, { Component } from 'react';
import { createRoot } from 'react-dom/client';
import './visa.css';
import './app.css';
import App from './App.jsx';

// Dernier filet : si l'application plante avant ou autour des écrans, on montre l'erreur et une sortie
// (se déconnecter efface la session gardée sur ce poste), jamais une fenêtre vide.
class Secours extends Component {
  constructor(p) { super(p); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('Erreur de l\'application :', error, info?.componentStack); }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const sortir = () => { try { localStorage.removeItem('deniz.token'); localStorage.removeItem('deniz.scope'); } catch { /* rien */ } window.location.hash = '#/journee'; window.location.reload(); };
    return (
      <div className="connexion-impossible">
        <img src="/logo.png" alt="Deniz Voyages" width="260" />
        <h1>L'application a rencontré un problème</h1>
        <p>Les données ne sont pas perdues. Détail à transmettre : {String(error?.message || error)}</p>
        <div className="actions">
          <button type="button" className="bouton plein" onClick={() => window.location.reload()}>Réessayer</button>
          <button type="button" className="bouton" onClick={sortir}>Se déconnecter et recommencer</button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')).render(<Secours><App /></Secours>);
