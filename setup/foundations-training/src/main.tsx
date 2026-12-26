import React from 'react';
import {createRoot} from 'react-dom/client';
import Player from './player';
import ClubMemberDashboard from './club-member-dashboard';
import MemberLogin from './member-login';
import {emailLoginMode} from './member-session';
import './style.css';
createRoot(document.getElementById('root')!).render(emailLoginMode()?<MemberLogin>{(window as any).BSSC_MEMBER_DASHBOARD?<ClubMemberDashboard/>:<Player/>}</MemberLogin>:<Player/>);

