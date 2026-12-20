import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Services() {
  return <Document ecran="services" ligne={['Services']} talons={<TalonsTete titre="Services" />} gauche={<TitrePage>Services</TitrePage>} droite={null} />;
}
