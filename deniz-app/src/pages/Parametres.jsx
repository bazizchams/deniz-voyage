import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Parametres() {
  return <Document ecran="parametres" ligne={['Paramètres']} talons={<TalonsTete titre="Paramètres" />} gauche={<TitrePage>Paramètres</TitrePage>} droite={null} />;
}
