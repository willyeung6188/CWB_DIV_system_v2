const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf8');

// 1. First button
content = content.replace(
  '<button \n                                  onClick={() => {\n                                    const isExchangeReturn',
  '<button \n                                  disabled={uniformTransactionType === \'restock\'}\n                                  onClick={() => {\n                                    if (uniformTransactionType === \'restock\') return;\n                                    const isExchangeReturn'
);

// 2. Minus button class
content = content.replace(
  'className="w-8 h-8 rounded-xl bg-m3-surface flex items-center justify-center hover:bg-m3-primary hover:text-m3-on-primary transition-all shadow-sm border border-m3-outline/5 active:scale-95"\n                                >\n                                  <Minus',
  'className={`w-8 h-8 rounded-xl bg-m3-surface flex items-center justify-center transition-all shadow-sm border border-m3-outline/5 active:scale-95 ${uniformTransactionType === \'restock\' ? \'opacity-30 cursor-not-allowed\' : \'hover:bg-m3-primary hover:text-m3-on-primary\'}`}\n                                >\n                                  <Minus'
);

// 3. Span
content = content.replace(
  '<span className="font-mono font-bold text-lg w-10 text-center text-m3-on-surface">{state.quantity}</span>',
  '<span className={`font-mono font-bold text-lg w-10 text-center text-m3-on-surface ${uniformTransactionType === \'restock\' ? \'opacity-50\' : \'\'}`}>{state.quantity}</span>'
);

// 4. Second button
content = content.replace(
  '<button \n                                  onClick={() => {\n                                    const newQty = state.quantity + 1;',
  '<button \n                                  disabled={uniformTransactionType === \'restock\'}\n                                  onClick={() => {\n                                    if (uniformTransactionType === \'restock\') return;\n                                    const newQty = state.quantity + 1;'
);

// 5. Plus button class
content = content.replace(
  'className="w-8 h-8 rounded-xl bg-m3-surface flex items-center justify-center hover:bg-m3-primary hover:text-m3-on-primary transition-all shadow-sm border border-m3-outline/5 active:scale-95"\n                                >\n                                  <Plus',
  'className={`w-8 h-8 rounded-xl bg-m3-surface flex items-center justify-center transition-all shadow-sm border border-m3-outline/5 active:scale-95 ${uniformTransactionType === \'restock\' ? \'opacity-30 cursor-not-allowed\' : \'hover:bg-m3-primary hover:text-m3-on-primary\'}`}\n                                >\n                                  <Plus'
);

fs.writeFileSync('src/App.tsx', content);
console.log('Successfully updated App.tsx');
