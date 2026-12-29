import type {Entry} from '../api/types'
import {cx} from '../ui/looks'
import {iconOf} from './icons'

/** From Material Icon Theme, under the MIT (material-icons-LICENSE.txt). Only those of icons.ts go to the page, written inside it. */
const PICTURES = import.meta.glob<string>('../../../node_modules/material-icon-theme/icons/{audio,console,css,database,document,file,folder,folder-backup,folder-backup-open,folder-config,folder-config-open,folder-database,folder-database-open,folder-global,folder-global-open,folder-i18n,folder-i18n-open,folder-images,folder-images-open,folder-lib,folder-lib-open,folder-log,folder-log-open,folder-open,folder-plugin,folder-plugin-open,folder-resource,folder-resource-open,folder-scripts,folder-scripts-open,folder-temp,folder-temp-open,html,image,jar,java,javaclass,javascript,json,key,lock,log,lua,markdown,minecraft,mrpack,powershell,python,settings,svg,table,toml,tune,typescript,xml,yaml,zip}.svg', {query: '?inline', import: 'default', eager: true})

export const FileIcon = ({of, open, className}: {of: Pick<Entry, 'name' | 'folder'>, open?: boolean, className?: string}) =>
  <img className={cx('size-4.5 flex-none', className)} src={PICTURES[`../../../node_modules/material-icon-theme/icons/${iconOf(of, open)}.svg`]} alt="" width={18} height={18} draggable={false}/>
