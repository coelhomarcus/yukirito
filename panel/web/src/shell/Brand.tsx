import icon from '../assets/icon.svg'

/** The name, with its mark. */
export const Brand = ({size = 32, className}: {size?: number, className?: string}) => <><img src={icon} alt="" width={size} height={size}/><span className={className}>yukirito</span></>
