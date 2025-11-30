import React, { useEffect, useRef, useState } from 'react';
import { EditorCore, EditorState } from '../core/EditorCore';
import { Icons } from '../core/icons';

const Icon = ({ path }: { path: string }) => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
        <path d={path} />
    </svg>
);

export interface AdvancedEditorProps {
  initialValue?: string;
  onChange?: (html: string) => void;
  onClose?: () => void;
  className?: string;
}

export const AdvancedEditor: React.FC<AdvancedEditorProps> = ({
  initialValue = '',
  onChange,
  onClose,
  className,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorCore | null>(null);
  const [state, setState] = useState<EditorState>({
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    subscript: false,
    superscript: false,
    list: null,
  });

  // Use refs for callbacks to avoid re-instantiating EditorCore on prop changes
  const onChangeRef = useRef(onChange);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
      onChangeRef.current = onChange;
      onCloseRef.current = onClose;
  }, [onChange, onClose]);

  useEffect(() => {
    if (containerRef.current) {
      editorRef.current = new EditorCore(containerRef.current, {
        initialValue,
        onChange: (html) => onChangeRef.current?.(html),
        onStateChange: (newState) => setState(newState),
        onClose: () => onCloseRef.current?.(),
      });
    }
    return () => {
      editorRef.current?.destroy();
    };
  }, []); // Run once on mount

  const exec = (cmd: string, val?: string) => {
    // Prevent default mousedown to avoid losing focus from editor (though EditorCore handles refocus)
    editorRef.current?.execCmd(cmd, val);
  };

  const handleBtnClick = (e: React.MouseEvent, cmd: string, val?: string) => {
      e.preventDefault(); // crucial to prevent focus loss
      exec(cmd, val);
  }

  return (
    <div className={`editor-wrapper ${className || ''}`}>
      <div className="editor-toolbar">
        {/* Formatting */}
        <button
          className={state.bold ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'bold')}
          title="Bold"
        >
          <Icon path={Icons.bold} />
        </button>
        <button
          className={state.italic ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'italic')}
          title="Italic"
        >
          <Icon path={Icons.italic} />
        </button>
        <button
          className={state.underline ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'underline')}
          title="Underline"
        >
          <Icon path={Icons.underline} />
        </button>
        <button
          className={state.strikethrough ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'strikethrough')}
          title="Strikethrough"
        >
          <Icon path={Icons.strikethrough} />
        </button>

        <div className="separator" />

        {/* Script */}
        <button
          className={state.subscript ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'subscript')}
          title="Subscript"
        >
           <Icon path={Icons.subscript} />
        </button>
        <button
          className={state.superscript ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'superscript')}
          title="Superscript"
        >
           <Icon path={Icons.superscript} />
        </button>

         <div className="separator" />

        {/* Lists */}
        <button
          className={state.list === 'unordered' ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'insertUnorderedList')}
          title="Bullet List"
        >
           <Icon path={Icons.unorderedList} />
        </button>
        <button
          className={state.list === 'ordered' ? 'active' : ''}
          onMouseDown={(e) => handleBtnClick(e, 'insertOrderedList')}
          title="Numbered List"
        >
           <Icon path={Icons.orderedList} />
        </button>

        <div className="separator" />

        {/* Colors */}
         <label>
            T:
            <input
                type="color"
                onChange={(e) => exec('foreColor', e.target.value)}
                title="Text Color"
            />
        </label>
        <label>
            Bg:
            <input
                type="color"
                onChange={(e) => exec('hiliteColor', e.target.value)}
                title="Highlight Color"
            />
        </label>

        <div className="separator" />

         {/* Font */}
         <select onChange={(e) => exec('fontName', e.target.value)} title="Font Family">
            <option value="Sans-Serif">Sans Serif</option>
            <option value="Serif">Serif</option>
            <option value="Monospace">Monospace</option>
         </select>
         <select onChange={(e) => exec('fontSize', e.target.value)} title="Font Size">
            <option value="1">Tiny</option>
            <option value="3">Normal</option>
            <option value="5">Large</option>
            <option value="7">Huge</option>
         </select>

         <div className="separator" />

         {/* Advanced Lists */}
         <select onChange={(e) => exec('insertOrderedList', e.target.value)} title="List Type">
             <option value="1">1, 2, 3</option>
             <option value="a">a, b, c</option>
             <option value="A">A, B, C</option>
             <option value="i">i, ii, iii</option>
             <option value="I">I, II, III</option>
         </select>

         <div className="separator" />

         {/* Close */}
         <button onClick={() => editorRef.current?.close()} title="Close">
            <Icon path={Icons.close} />
         </button>

      </div>
      <div ref={containerRef} />
    </div>
  );
};
