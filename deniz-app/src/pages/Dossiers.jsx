import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Dossiers() {
  return <Document ecran="dossiers" ligne={['Dossiers']} talons={<TalonsTete titre="Dossiers" />} gauche={<TitrePage>Dossiers</TitrePage>} droite={null} />;
}
