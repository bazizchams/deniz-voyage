import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Fournisseurs() {
  return <Document ecran="fournisseurs" ligne={['Fournisseurs']} talons={<TalonsTete titre="Fournisseurs" />} gauche={<TitrePage>Fournisseurs</TitrePage>} droite={null} />;
}
