import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Chiffres() {
  return <Document ecran="chiffres" ligne={['Chiffres']} talons={<TalonsTete titre="Chiffres" />} gauche={<TitrePage>Chiffres</TitrePage>} droite={null} />;
}
