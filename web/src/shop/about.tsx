import { Go, usePage, useSide } from '../shared/side.tsx';

export function About() {
  usePage('About');
  const { settings } = useSide();
  return (
    <div className="wrap page about">
      <h1 tabIndex={-1}>Art, found by feeling.</h1>
      <p className="lede">{`${settings.name} is a practice shop for independent artists. You say how a room should feel, and it shows you work that fits.`}</p>
      <section><h2>What is made up</h2><p>The artists, their stories and their work are invented. Orders are practice too. No real money moves, nothing is sent, and there is nowhere to enter a card.</p>{settings.credit && <p>The name in the copyright line below is one of those invented artists. The real copyright is in the license that comes with the code, and it covers the pictures too.</p>}</section>
      <section><h2>How the search works</h2><p>It reads your words for feelings, colors, sizes, prices and subjects, and compares them with what each artist wrote. The line under each work says which of your words it met. No profile of you is made.</p></section>
      <section>
        <h2>What is kept, and for how long</h2>
        <ul className="rows">
          <li className="dated"><strong>In this browser</strong><span>Your basket, light or dark, and the keys that open your orders, until you clear them. While an order is being sent, its details stay here until the shop answers.</span></li>
          <li className="dated"><strong>With an order</strong><span>Your name, email, address and note. The gallery’s owner sees all of it. The artist sees your name, address and note, never your email. Once an order is finished you can erase them yourself. Otherwise they are erased 90 days later.</span></li>
          <li className="dated"><strong>What you search</strong><span>Your words are in the address of the results page, so you can go back or share it. They are not saved with your name.</span></li>
        </ul>
        <p><Go to="/orders">Find an order or clear your list</Go></p>
      </section>
    </div>
  );
}
